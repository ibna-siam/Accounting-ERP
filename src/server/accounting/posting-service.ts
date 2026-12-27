import "server-only";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  accountingIdempotencyKeys,
  accountingSettings,
  accounts,
  journalEntries,
  journalLines,
} from "@/lib/db/schema";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";
import {
  AuthorizationError,
  ConflictError,
  NotFoundError,
  UnbalancedJournalError,
  ValidationError,
} from "@/lib/errors";
import { recordAuditEvent } from "@/server/audit/service";
import { requirePermission } from "@/server/auth/guards";
import type { DbTransaction } from "@/server/transactions/with-transaction";
import { withTransaction } from "@/server/transactions/with-transaction";
import { assertDatePostingAllowed, getOrInitAccountingSettings } from "./periods-service";

export interface JournalLineInput {
  accountId: string;
  description?: string | null;
  debitAmount: string | number;
  creditAmount: string | number;
  reference?: string | null;
  metadata?: Record<string, unknown>;
}

export interface CreateJournalInput {
  organizationId: string;
  companyId: string;
  transactionDate: string;
  description: string;
  referenceNumber?: string | null;
  sourceType?: "MANUAL" | "OPENING_BALANCE" | "ADJUSTMENT" | "SYSTEM";
  sourceId?: string | null;
  currencyCode?: string;
  exchangeRate?: string;
  lines: JournalLineInput[];
}

export function validateJournalLines(lines: JournalLineInput[]) {
  if (!Array.isArray(lines) || lines.length < 2) {
    throw new ValidationError("A journal entry requires at least two lines.");
  }

  let totalDebit = toDecimal(0);
  let totalCredit = toDecimal(0);
  let hasDebit = false;
  let hasCredit = false;

  const normalized = lines.map((line, idx) => {
    const d = toDecimal(line.debitAmount);
    const c = toDecimal(line.creditAmount);

    if (d.isNegative() || c.isNegative()) {
      throw new ValidationError(`Line ${idx + 1}: negative debit or credit amounts are not permitted.`);
    }
    if (d.gt(0) && c.gt(0)) {
      throw new ValidationError(`Line ${idx + 1}: a single line cannot have both debit and credit amounts.`);
    }
    if (d.isZero() && c.isZero()) {
      throw new ValidationError(`Line ${idx + 1}: amount must be greater than zero.`);
    }

    if (d.gt(0)) hasDebit = true;
    if (c.gt(0)) hasCredit = true;
    totalDebit = totalDebit.plus(d);
    totalCredit = totalCredit.plus(c);

    return {
      ...line,
      lineSequence: idx + 1,
      debitFixed: toFixedMoney4(d),
      creditFixed: toFixedMoney4(c),
    };
  });

  if (!hasDebit || !hasCredit) {
    throw new UnbalancedJournalError("Journal entry must contain at least one debit line and one credit line.");
  }

  if (!totalDebit.toDecimalPlaces(4).equals(totalCredit.toDecimalPlaces(4))) {
    throw new UnbalancedJournalError(
      `Journal entry is unbalanced: debits (${totalDebit.toFixed(4)}) != credits (${totalCredit.toFixed(4)}).`
    );
  }

  return {
    lines: normalized,
    totalDebitFixed: toFixedMoney4(totalDebit),
    totalCreditFixed: toFixedMoney4(totalCredit),
  };
}

async function nextJournalNumber(tx: DbTransaction, companyId: string): Promise<number> {
  const [latest] = await tx
    .select({ maxNum: sql<number>`COALESCE(MAX(${journalEntries.journalNumber}), 0)` })
    .from(journalEntries)
    .where(eq(journalEntries.companyId, companyId));
  return Number(latest?.maxNum ?? 0) + 1;
}

async function validateAccountsEligible(
  tx: DbTransaction,
  companyId: string,
  accountIds: string[]
) {
  const uniqueIds = Array.from(new Set(accountIds));
  const rows = await tx
    .select()
    .from(accounts)
    .where(and(eq(accounts.companyId, companyId), inArray(accounts.id, uniqueIds)));

  if (rows.length !== uniqueIds.length) {
    throw new ValidationError("One or more accounts do not belong to this company.");
  }

  for (const acc of rows) {
    if (acc.status !== "ACTIVE") {
      throw new ValidationError(`Account ${acc.code} (${acc.name}) is ${acc.status} and cannot receive postings.`);
    }
    if (!acc.isPostable) {
      throw new ValidationError(`Account ${acc.code} (${acc.name}) is a non-postable parent/summary account.`);
    }
  }
}

export const AccountingPostingService = {
  async createDraft(input: CreateJournalInput) {
    const ctx = await requirePermission("journal_entries.create", {
      organizationId: input.organizationId,
      companyId: input.companyId,
    });

    const validated = validateJournalLines(input.lines);

    return withTransaction(async (tx) => {
      await validateAccountsEligible(
        tx,
        input.companyId,
        validated.lines.map((l) => l.accountId)
      );

      const journalNumber = await nextJournalNumber(tx, input.companyId);

      const [entry] = await tx
        .insert(journalEntries)
        .values({
          companyId: input.companyId,
          journalNumber,
          transactionDate: input.transactionDate,
          referenceNumber: input.referenceNumber ?? null,
          description: input.description.trim(),
          sourceType: input.sourceType ?? "MANUAL",
          sourceId: input.sourceId ?? null,
          status: "DRAFT",
          currencyCode: (input.currencyCode ?? ctx.company.baseCurrency).toUpperCase(),
          exchangeRate: input.exchangeRate ?? "1.00000000",
          totalDebit: validated.totalDebitFixed,
          totalCredit: validated.totalCreditFixed,
          createdByUserId: ctx.user.id,
        })
        .returning();

      await tx.insert(journalLines).values(
        validated.lines.map((l) => ({
          companyId: input.companyId,
          journalEntryId: entry.id,
          lineSequence: l.lineSequence,
          accountId: l.accountId,
          description: l.description ?? null,
          debitAmount: l.debitFixed,
          creditAmount: l.creditFixed,
          reference: l.reference ?? null,
          metadata: l.metadata ?? {},
        }))
      );

      await recordAuditEvent(
        {
          organizationId: input.organizationId,
          companyId: input.companyId,
          actorUserId: ctx.user.id,
          eventType: "journal_entry.draft_created",
          targetType: "journal_entry",
          targetId: entry.id,
          metadata: { journalNumber: entry.journalNumber, totalDebit: entry.totalDebit },
        },
        tx
      );

      return entry;
    });
  },

  async updateDraft(params: {
    organizationId: string;
    companyId: string;
    journalEntryId: string;
    transactionDate?: string;
    description?: string;
    referenceNumber?: string | null;
    lines: JournalLineInput[];
  }) {
    const ctx = await requirePermission("journal_entries.update", {
      organizationId: params.organizationId,
      companyId: params.companyId,
    });

    const validated = validateJournalLines(params.lines);

    return withTransaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(journalEntries)
        .where(
          and(eq(journalEntries.id, params.journalEntryId), eq(journalEntries.companyId, params.companyId))
        );

      if (!existing) throw new NotFoundError("Journal entry not found.");
      if (existing.status !== "DRAFT") {
        throw new AuthorizationError("Posted or reversed journal entries are immutable and cannot be edited.");
      }

      await validateAccountsEligible(
        tx,
        params.companyId,
        validated.lines.map((l) => l.accountId)
      );

      const [updated] = await tx
        .update(journalEntries)
        .set({
          ...(params.transactionDate ? { transactionDate: params.transactionDate } : {}),
          ...(params.description ? { description: params.description.trim() } : {}),
          ...(params.referenceNumber !== undefined ? { referenceNumber: params.referenceNumber } : {}),
          totalDebit: validated.totalDebitFixed,
          totalCredit: validated.totalCreditFixed,
          updatedAt: new Date(),
        })
        .where(eq(journalEntries.id, existing.id))
        .returning();

      await tx.delete(journalLines).where(eq(journalLines.journalEntryId, existing.id));
      await tx.insert(journalLines).values(
        validated.lines.map((l) => ({
          companyId: params.companyId,
          journalEntryId: existing.id,
          lineSequence: l.lineSequence,
          accountId: l.accountId,
          description: l.description ?? null,
          debitAmount: l.debitFixed,
          creditAmount: l.creditFixed,
          reference: l.reference ?? null,
          metadata: l.metadata ?? {},
        }))
      );

      await recordAuditEvent(
        {
          organizationId: params.organizationId,
          companyId: params.companyId,
          actorUserId: ctx.user.id,
          eventType: "journal_entry.draft_updated",
          targetType: "journal_entry",
          targetId: existing.id,
        },
        tx
      );

      return updated;
    });
  },

  async deleteDraft(params: { organizationId: string; companyId: string; journalEntryId: string }) {
    const ctx = await requirePermission("journal_entries.delete_draft", {
      organizationId: params.organizationId,
      companyId: params.companyId,
    });

    return withTransaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(journalEntries)
        .where(
          and(eq(journalEntries.id, params.journalEntryId), eq(journalEntries.companyId, params.companyId))
        );

      if (!existing) throw new NotFoundError("Journal entry not found.");
      if (existing.status !== "DRAFT") {
        throw new AuthorizationError("Posted or reversed journal entries cannot be deleted.");
      }

      await tx.delete(journalEntries).where(eq(journalEntries.id, existing.id));

      await recordAuditEvent(
        {
          organizationId: params.organizationId,
          companyId: params.companyId,
          actorUserId: ctx.user.id,
          eventType: "journal_entry.draft_deleted",
          targetType: "journal_entry",
          targetId: existing.id,
        },
        tx
      );
    });
  },

  async postJournal(params: {
    organizationId: string;
    companyId: string;
    idempotencyKey: string;
    journalEntryId?: string;
    directInput?: Omit<CreateJournalInput, "organizationId" | "companyId">;
  }) {
    const ctx = await requirePermission("journal_entries.post", {
      organizationId: params.organizationId,
      companyId: params.companyId,
    });

    const hasElevatedPeriodPermission =
      ctx.permissions.has("accounting_periods.manage") ||
      ctx.permissions.has("accounting_periods.reopen");

    return withTransaction(async (tx) => {
      // 1. Idempotency check
      const [existingIdem] = await tx
        .select()
        .from(accountingIdempotencyKeys)
        .where(
          and(
            eq(accountingIdempotencyKeys.companyId, params.companyId),
            eq(accountingIdempotencyKeys.idempotencyKey, params.idempotencyKey)
          )
        );

      if (existingIdem) {
        const [alreadyPosted] = await tx
          .select()
          .from(journalEntries)
          .where(eq(journalEntries.id, existingIdem.resourceId));
        if (alreadyPosted) return alreadyPosted;
      }

      let entryToPostId = params.journalEntryId;
      let txDate: string;
      let linesToValidate: JournalLineInput[];

      if (entryToPostId) {
        const [draft] = await tx
          .select()
          .from(journalEntries)
          .where(and(eq(journalEntries.id, entryToPostId), eq(journalEntries.companyId, params.companyId)));

        if (!draft) throw new NotFoundError("Journal entry not found.");
        if (draft.status !== "DRAFT") {
          throw new ConflictError(`Journal entry is already ${draft.status}.`);
        }

        const draftLines = await tx
          .select()
          .from(journalLines)
          .where(eq(journalLines.journalEntryId, draft.id));

        txDate = draft.transactionDate;
        linesToValidate = draftLines.map((l) => ({
          accountId: l.accountId,
          description: l.description,
          debitAmount: l.debitAmount,
          creditAmount: l.creditAmount,
          reference: l.reference,
          metadata: l.metadata,
        }));
      } else if (params.directInput) {
        txDate = params.directInput.transactionDate;
        linesToValidate = params.directInput.lines;
      } else {
        throw new ValidationError("Either journalEntryId or directInput must be supplied.");
      }

      // 2. Balance & line rules
      const validated = validateJournalLines(linesToValidate);

      // 3. Account eligibility & company ownership
      await validateAccountsEligible(
        tx,
        params.companyId,
        validated.lines.map((l) => l.accountId)
      );

      // 4. Period & Two-Tier Lock Date check
      const period = await assertDatePostingAllowed(tx, {
        companyId: params.companyId,
        transactionDate: txDate,
        hasElevatedPeriodPermission,
      });

      const now = new Date();
      let postedEntry;

      if (entryToPostId) {
        const [updated] = await tx
          .update(journalEntries)
          .set({
            status: "POSTED",
            accountingPeriodId: period?.id ?? null,
            totalDebit: validated.totalDebitFixed,
            totalCredit: validated.totalCreditFixed,
            postedByUserId: ctx.user.id,
            postedAt: now,
            updatedAt: now,
          })
          .where(eq(journalEntries.id, entryToPostId))
          .returning();
        postedEntry = updated;
      } else if (params.directInput) {
        const journalNumber = await nextJournalNumber(tx, params.companyId);
        const [created] = await tx
          .insert(journalEntries)
          .values({
            companyId: params.companyId,
            journalNumber,
            transactionDate: params.directInput.transactionDate,
            accountingPeriodId: period?.id ?? null,
            referenceNumber: params.directInput.referenceNumber ?? null,
            description: params.directInput.description.trim(),
            sourceType: params.directInput.sourceType ?? "MANUAL",
            sourceId: params.directInput.sourceId ?? null,
            status: "POSTED",
            currencyCode: (params.directInput.currencyCode ?? ctx.company.baseCurrency).toUpperCase(),
            exchangeRate: params.directInput.exchangeRate ?? "1.00000000",
            totalDebit: validated.totalDebitFixed,
            totalCredit: validated.totalCreditFixed,
            createdByUserId: ctx.user.id,
            postedByUserId: ctx.user.id,
            postedAt: now,
          })
          .returning();

        await tx.insert(journalLines).values(
          validated.lines.map((l) => ({
            companyId: params.companyId,
            journalEntryId: created.id,
            lineSequence: l.lineSequence,
            accountId: l.accountId,
            description: l.description ?? null,
            debitAmount: l.debitFixed,
            creditAmount: l.creditFixed,
            reference: l.reference ?? null,
            metadata: l.metadata ?? {},
          }))
        );
        postedEntry = created;
      } else {
        throw new ValidationError("Invalid posting state.");
      }

      await tx.insert(accountingIdempotencyKeys).values({
        companyId: params.companyId,
        idempotencyKey: params.idempotencyKey,
        operation: "POST_JOURNAL",
        resourceId: postedEntry.id,
      });

      await recordAuditEvent(
        {
          organizationId: params.organizationId,
          companyId: params.companyId,
          actorUserId: ctx.user.id,
          eventType: "journal_entry.posted",
          targetType: "journal_entry",
          targetId: postedEntry.id,
          metadata: {
            journalNumber: postedEntry.journalNumber,
            transactionDate: postedEntry.transactionDate,
            totalDebit: postedEntry.totalDebit,
          },
        },
        tx
      );

      return postedEntry;
    });
  },

  async reverseJournal(params: {
    organizationId: string;
    companyId: string;
    journalEntryId: string;
    reversalDate: string;
    reversalReason: string;
    idempotencyKey: string;
  }) {
    if (!params.reversalReason.trim()) {
      throw new ValidationError("Reversal reason is required.");
    }

    const ctx = await requirePermission("journal_entries.reverse", {
      organizationId: params.organizationId,
      companyId: params.companyId,
    });

    const hasElevatedPeriodPermission =
      ctx.permissions.has("accounting_periods.manage") ||
      ctx.permissions.has("accounting_periods.reopen");

    return withTransaction(async (tx) => {
      const [existingIdem] = await tx
        .select()
        .from(accountingIdempotencyKeys)
        .where(
          and(
            eq(accountingIdempotencyKeys.companyId, params.companyId),
            eq(accountingIdempotencyKeys.idempotencyKey, params.idempotencyKey)
          )
        );

      if (existingIdem) {
        const [alreadyReversed] = await tx
          .select()
          .from(journalEntries)
          .where(eq(journalEntries.id, existingIdem.resourceId));
        if (alreadyReversed) return alreadyReversed;
      }

      const [original] = await tx
        .select()
        .from(journalEntries)
        .where(
          and(eq(journalEntries.id, params.journalEntryId), eq(journalEntries.companyId, params.companyId))
        );

      if (!original) throw new NotFoundError("Journal entry not found.");
      if (original.status === "REVERSED" || original.reversedByJournalEntryId) {
        throw new ConflictError("Journal entry has already been reversed.");
      }
      if (original.status !== "POSTED") {
        throw new ValidationError("Only POSTED journal entries can be reversed.");
      }

      const period = await assertDatePostingAllowed(tx, {
        companyId: params.companyId,
        transactionDate: params.reversalDate,
        hasElevatedPeriodPermission,
      });

      const origLines = await tx
        .select()
        .from(journalLines)
        .where(eq(journalLines.journalEntryId, original.id));

      const journalNumber = await nextJournalNumber(tx, params.companyId);
      const now = new Date();

      const [reversalEntry] = await tx
        .insert(journalEntries)
        .values({
          companyId: params.companyId,
          journalNumber,
          transactionDate: params.reversalDate,
          accountingPeriodId: period?.id ?? null,
          referenceNumber: original.referenceNumber ? `REV-${original.referenceNumber}` : null,
          description: `Reversal of JRN-${original.journalNumber}: ${params.reversalReason.trim()}`,
          sourceType: "REVERSAL",
          sourceId: original.id,
          status: "POSTED",
          currencyCode: original.currencyCode,
          exchangeRate: original.exchangeRate,
          totalDebit: original.totalCredit,
          totalCredit: original.totalDebit,
          reversesJournalEntryId: original.id,
          reversalReason: params.reversalReason.trim(),
          createdByUserId: ctx.user.id,
          postedByUserId: ctx.user.id,
          postedAt: now,
        })
        .returning();

      await tx.insert(journalLines).values(
        origLines.map((l) => ({
          companyId: params.companyId,
          journalEntryId: reversalEntry.id,
          lineSequence: l.lineSequence,
          accountId: l.accountId,
          description: l.description ? `Reversal: ${l.description}` : "Reversal",
          debitAmount: l.creditAmount,
          creditAmount: l.debitAmount,
          reference: l.reference,
          metadata: l.metadata,
        }))
      );

      await tx
        .update(journalEntries)
        .set({
          status: "REVERSED",
          reversedByJournalEntryId: reversalEntry.id,
          updatedAt: now,
        })
        .where(eq(journalEntries.id, original.id));

      await tx.insert(accountingIdempotencyKeys).values({
        companyId: params.companyId,
        idempotencyKey: params.idempotencyKey,
        operation: "REVERSE_JOURNAL",
        resourceId: reversalEntry.id,
      });

      await recordAuditEvent(
        {
          organizationId: params.organizationId,
          companyId: params.companyId,
          actorUserId: ctx.user.id,
          eventType: "journal_entry.reversed",
          targetType: "journal_entry",
          targetId: original.id,
          metadata: {
            reversalEntryId: reversalEntry.id,
            reversalJournalNumber: reversalEntry.journalNumber,
            reason: params.reversalReason.trim(),
          },
        },
        tx
      );

      return reversalEntry;
    });
  },

  async postOpeningBalances(params: {
    organizationId: string;
    companyId: string;
    transactionDate: string;
    idempotencyKey: string;
    lines: JournalLineInput[];
  }) {
    const ctx = await requirePermission("journal_entries.post", {
      organizationId: params.organizationId,
      companyId: params.companyId,
    });

    const settings = await getOrInitAccountingSettings(params.companyId);
    if (settings.openingBalancePosted) {
      throw new ConflictError("Opening balances have already been posted for this company. Use an adjustment journal.");
    }

    const posted = await this.postJournal({
      organizationId: params.organizationId,
      companyId: params.companyId,
      idempotencyKey: params.idempotencyKey,
      directInput: {
        transactionDate: params.transactionDate,
        referenceNumber: "OPENING-BAL",
        description: "Company Opening Balances",
        sourceType: "OPENING_BALANCE",
        lines: params.lines,
      },
    });

    await getDb()
      .update(accountingSettings)
      .set({ openingBalancePosted: true, updatedByUserId: ctx.user.id, updatedAt: new Date() })
      .where(eq(accountingSettings.companyId, params.companyId));

    return posted;
  },

  async listJournals(params: { companyId: string; status?: string }) {
    const db = getDb();
    const rows = await db
      .select()
      .from(journalEntries)
      .where(eq(journalEntries.companyId, params.companyId))
      .orderBy(desc(journalEntries.transactionDate), desc(journalEntries.journalNumber));

    return params.status ? rows.filter((r) => r.status === params.status) : rows;
  },
};
