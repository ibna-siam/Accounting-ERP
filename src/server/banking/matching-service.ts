import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  accounts,
  bankAccounts,
  bankStatementTransactions,
  bankTransactionMatches,
  journalEntries,
  journalLines,
} from "@/lib/db/schema";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { AccountingPostingService } from "@/server/accounting/posting-service";
import { recordAuditEvent } from "@/server/audit/service";
import { withTransaction } from "@/server/transactions/with-transaction";
import {
  buildBankAdjustmentJournalLines,
  scoreMatchCandidates,
  type MatchCandidateBookItem,
} from "./matching-engine";

export async function getSuggestedMatchesForStatementTx(params: {
  companyId: string;
  statementTransactionId: string;
  dateToleranceDays?: number;
}) {
  const db = getDb();
  const [stmtTx] = await db
    .select()
    .from(bankStatementTransactions)
    .where(
      and(
        eq(bankStatementTransactions.id, params.statementTransactionId),
        eq(bankStatementTransactions.companyId, params.companyId)
      )
    );
  if (!stmtTx) throw new NotFoundError("Statement transaction not found in this company.");

  const [bankAcc] = await db
    .select()
    .from(bankAccounts)
    .where(and(eq(bankAccounts.id, stmtTx.bankAccountId), eq(bankAccounts.companyId, params.companyId)));
  if (!bankAcc) throw new NotFoundError("Bank account not found.");

  // Find already-matched journalLineIds so we never suggest double-matching a ledger line
  const activeMatches = await db
    .select({ journalLineId: bankTransactionMatches.journalLineId })
    .from(bankTransactionMatches)
    .where(
      and(
        eq(bankTransactionMatches.companyId, params.companyId),
        eq(bankTransactionMatches.bankAccountId, bankAcc.id),
        eq(bankTransactionMatches.status, "ACTIVE")
      )
    );
  const matchedLineIds = new Set(activeMatches.map((m) => m.journalLineId));

  const ledgerRows = await db
    .select({
      journalLineId: journalLines.id,
      journalEntryId: journalEntries.id,
      journalNumber: journalEntries.journalNumber,
      transactionDate: journalEntries.transactionDate,
      reference: journalEntries.referenceNumber,
      description: journalLines.description,
      debitAmount: journalLines.debitAmount,
      creditAmount: journalLines.creditAmount,
      currencyCode: journalEntries.currencyCode,
    })
    .from(journalLines)
    .innerJoin(journalEntries, eq(journalLines.journalEntryId, journalEntries.id))
    .where(
      and(
        eq(journalLines.companyId, params.companyId),
        eq(journalLines.accountId, bankAcc.linkedAccountId),
        eq(journalEntries.status, "POSTED")
      )
    );

  const candidates: MatchCandidateBookItem[] = ledgerRows
    .filter((r) => !matchedLineIds.has(r.journalLineId))
    .map((r) => ({
      journalLineId: r.journalLineId,
      journalEntryId: r.journalEntryId,
      journalNumber: `JE-${r.journalNumber}`,
      transactionDate: r.transactionDate,
      reference: r.reference,
      description: r.description ?? "",
      signedAmount: toFixedMoney4(toDecimal(r.debitAmount).minus(toDecimal(r.creditAmount))),
      currencyCode: r.currencyCode,
    }));

  return scoreMatchCandidates({
    statementDate: stmtTx.transactionDate,
    statementSignedAmount: stmtTx.signedAmount,
    statementCurrency: stmtTx.currencyCode,
    statementReference: stmtTx.reference,
    statementDescription: stmtTx.description,
    dateToleranceDays: params.dateToleranceDays ?? 5,
    candidates,
  });
}

/**
 * Matches an imported statement transaction to an existing posted GL journal line.
 * Strictly NEVER creates a duplicate GL posting.
 */
export async function matchStatementTransaction(params: {
  organizationId: string;
  companyId: string;
  statementTransactionId: string;
  journalLineId: string;
  actorUserId: string;
  matchReason?: string;
}) {
  return withTransaction(async (tx) => {
    const [stmtTx] = await tx
      .select()
      .from(bankStatementTransactions)
      .where(
        and(
          eq(bankStatementTransactions.id, params.statementTransactionId),
          eq(bankStatementTransactions.companyId, params.companyId)
        )
      )
      .for("update");
    if (!stmtTx) throw new NotFoundError("Statement transaction not found in this company.");
    if (stmtTx.matchingStatus === "MATCHED") {
      throw new ConflictError("Statement transaction is already matched.");
    }

    const [bankAcc] = await tx
      .select()
      .from(bankAccounts)
      .where(and(eq(bankAccounts.id, stmtTx.bankAccountId), eq(bankAccounts.companyId, params.companyId)));
    if (!bankAcc) throw new NotFoundError("Bank account not found.");

    const [jLine] = await tx
      .select({
        id: journalLines.id,
        accountId: journalLines.accountId,
        debitAmount: journalLines.debitAmount,
        creditAmount: journalLines.creditAmount,
        journalEntryId: journalEntries.id,
        currencyCode: journalEntries.currencyCode,
        status: journalEntries.status,
      })
      .from(journalLines)
      .innerJoin(journalEntries, eq(journalLines.journalEntryId, journalEntries.id))
      .where(and(eq(journalLines.id, params.journalLineId), eq(journalLines.companyId, params.companyId)));

    if (!jLine) throw new NotFoundError("Target General Ledger line not found in this company.");
    if (jLine.accountId !== bankAcc.linkedAccountId) {
      throw new ValidationError("Ledger line does not belong to this bank account's linked Chart of Accounts entry.");
    }
    if (jLine.status !== "POSTED") {
      throw new ValidationError("Only posted General Ledger lines can be matched.");
    }
    if (jLine.currencyCode !== stmtTx.currencyCode) {
      throw new ValidationError("Currency mismatch between statement transaction and General Ledger entry.");
    }

    const bookSigned = toDecimal(jLine.debitAmount).minus(toDecimal(jLine.creditAmount));
    if (!bookSigned.toDecimalPlaces(4).equals(toDecimal(stmtTx.signedAmount).toDecimalPlaces(4))) {
      throw new ValidationError("Exact signed amount equality is required for 1-to-1 bank matching.");
    }

    // Prevent double-matching the same GL line
    const existingLineMatch = await tx
      .select({ id: bankTransactionMatches.id })
      .from(bankTransactionMatches)
      .where(
        and(
          eq(bankTransactionMatches.companyId, params.companyId),
          eq(bankTransactionMatches.journalLineId, jLine.id),
          eq(bankTransactionMatches.status, "ACTIVE")
        )
      );
    if (existingLineMatch.length > 0) {
      throw new ConflictError("This General Ledger line is already matched to another statement transaction.");
    }

    const [match] = await tx
      .insert(bankTransactionMatches)
      .values({
        companyId: params.companyId,
        bankAccountId: bankAcc.id,
        statementTransactionId: stmtTx.id,
        journalEntryId: jLine.journalEntryId,
        journalLineId: jLine.id,
        matchType: "EXISTING_LEDGER",
        matchReason: params.matchReason ?? "Confirmed 1-to-1 match",
        matchedAmount: stmtTx.signedAmount,
        status: "ACTIVE",
        matchedByUserId: params.actorUserId,
      })
      .returning();

    await tx
      .update(bankStatementTransactions)
      .set({
        matchingStatus: "MATCHED",
        linkedJournalEntryId: jLine.journalEntryId,
        updatedAt: new Date(),
      })
      .where(eq(bankStatementTransactions.id, stmtTx.id));

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "bank_transaction.matched",
        targetType: "bank_statement_transaction",
        targetId: stmtTx.id,
        metadata: { journalEntryId: jLine.journalEntryId, journalLineId: jLine.id, amount: stmtTx.signedAmount },
      },
      tx
    );

    return match;
  });
}

export async function unmatchStatementTransaction(params: {
  organizationId: string;
  companyId: string;
  statementTransactionId: string;
  actorUserId: string;
  reason: string;
}) {
  return withTransaction(async (tx) => {
    const [stmtTx] = await tx
      .select()
      .from(bankStatementTransactions)
      .where(
        and(
          eq(bankStatementTransactions.id, params.statementTransactionId),
          eq(bankStatementTransactions.companyId, params.companyId)
        )
      )
      .for("update");
    if (!stmtTx) throw new NotFoundError("Statement transaction not found.");
    if (stmtTx.reconciliationStatus === "RECONCILED") {
      throw new ConflictError("Cannot unmatch a reconciled transaction. Reopen the reconciliation session first.");
    }

    await tx
      .update(bankTransactionMatches)
      .set({
        status: "UNMATCHED",
        unmatchedByUserId: params.actorUserId,
        unmatchedAt: new Date(),
        unmatchedReason: params.reason.trim(),
      })
      .where(
        and(
          eq(bankTransactionMatches.statementTransactionId, stmtTx.id),
          eq(bankTransactionMatches.status, "ACTIVE")
        )
      );

    const [updated] = await tx
      .update(bankStatementTransactions)
      .set({
        matchingStatus: "UNMATCHED",
        linkedJournalEntryId: null,
        updatedAt: new Date(),
      })
      .where(eq(bankStatementTransactions.id, stmtTx.id))
      .returning();

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "bank_transaction.unmatched",
        targetType: "bank_statement_transaction",
        targetId: stmtTx.id,
        metadata: { reason: params.reason },
      },
      tx
    );

    return updated;
  });
}

export async function excludeStatementTransaction(params: {
  organizationId: string;
  companyId: string;
  statementTransactionId: string;
  actorUserId: string;
  reason: string;
}) {
  return withTransaction(async (tx) => {
    const [stmtTx] = await tx
      .select()
      .from(bankStatementTransactions)
      .where(
        and(
          eq(bankStatementTransactions.id, params.statementTransactionId),
          eq(bankStatementTransactions.companyId, params.companyId)
        )
      )
      .for("update");
    if (!stmtTx) throw new NotFoundError("Statement transaction not found.");
    if (stmtTx.matchingStatus === "MATCHED" || stmtTx.reconciliationStatus === "RECONCILED") {
      throw new ConflictError("Matched or reconciled transactions cannot be excluded.");
    }

    const [updated] = await tx
      .update(bankStatementTransactions)
      .set({ matchingStatus: "EXCLUDED", notes: params.reason.trim(), updatedAt: new Date() })
      .where(eq(bankStatementTransactions.id, stmtTx.id))
      .returning();

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "bank_transaction.excluded",
        targetType: "bank_statement_transaction",
        targetId: updated.id,
        metadata: { reason: params.reason },
      },
      tx
    );

    return updated;
  });
}

/**
 * Categorizes an unmatched bank statement row (e.g., Bank Charge, Interest Received)
 * and posts a balanced journal entry EXCLUSIVELY via AccountingPostingService, then links it.
 */
export async function categorizeAndPostStatementTransaction(params: {
  organizationId: string;
  companyId: string;
  statementTransactionId: string;
  counterpartAccountId: string;
  description?: string;
  actorUserId: string;
  idempotencyKey: string;
}) {
  const db = getDb();
  const [stmtTx] = await db
    .select()
    .from(bankStatementTransactions)
    .where(
      and(
        eq(bankStatementTransactions.id, params.statementTransactionId),
        eq(bankStatementTransactions.companyId, params.companyId)
      )
    );
  if (!stmtTx) throw new NotFoundError("Statement transaction not found.");
  if (stmtTx.matchingStatus === "MATCHED" && stmtTx.linkedJournalEntryId) {
    throw new ConflictError("Statement transaction is already matched/posted.");
  }

  const [bankAcc] = await db
    .select()
    .from(bankAccounts)
    .where(and(eq(bankAccounts.id, stmtTx.bankAccountId), eq(bankAccounts.companyId, params.companyId)));
  if (!bankAcc) throw new NotFoundError("Bank account not found.");

  const [counterpart] = await db
    .select()
    .from(accounts)
    .where(and(eq(accounts.id, params.counterpartAccountId), eq(accounts.companyId, params.companyId)));
  if (!counterpart || !counterpart.isPostable || counterpart.status !== "ACTIVE") {
    throw new ValidationError("Counterpart account must be an active, postable account in this company.");
  }

  const descText = params.description?.trim() || stmtTx.description;
  const journalLinesInput = buildBankAdjustmentJournalLines({
    bankLedgerAccountId: bankAcc.linkedAccountId,
    counterpartAccountId: counterpart.id,
    signedAmount: stmtTx.signedAmount,
    description: descText,
    reference: stmtTx.reference,
  });

  const postedJournal = await AccountingPostingService.postJournal({
    organizationId: params.organizationId,
    companyId: params.companyId,
    idempotencyKey: params.idempotencyKey,
    directInput: {
      transactionDate: stmtTx.transactionDate,
      referenceNumber: stmtTx.reference ?? undefined,
      description: `Bank Transaction: ${descText}`,
      sourceType: "SYSTEM",
      sourceId: stmtTx.id,
      currencyCode: stmtTx.currencyCode,
      lines: journalLinesInput,
    },
  });

  // Find the posted bank-account journal line to record the 1-to-1 match
  const [bankLine] = await db
    .select({ id: journalLines.id })
    .from(journalLines)
    .where(
      and(
        eq(journalLines.journalEntryId, postedJournal.id),
        eq(journalLines.accountId, bankAcc.linkedAccountId)
      )
    );

  return withTransaction(async (tx) => {
    if (bankLine) {
      await tx.insert(bankTransactionMatches).values({
        companyId: params.companyId,
        bankAccountId: bankAcc.id,
        statementTransactionId: stmtTx.id,
        journalEntryId: postedJournal.id,
        journalLineId: bankLine.id,
        matchType: "NEW_POSTING",
        matchReason: `Posted to ${counterpart.code} — ${counterpart.name}`,
        matchedAmount: stmtTx.signedAmount,
        status: "ACTIVE",
        matchedByUserId: params.actorUserId,
      });
    }

    const [updated] = await tx
      .update(bankStatementTransactions)
      .set({
        matchingStatus: "MATCHED",
        linkedJournalEntryId: postedJournal.id,
        updatedAt: new Date(),
      })
      .where(eq(bankStatementTransactions.id, stmtTx.id))
      .returning();

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "bank_transaction.categorized_and_posted",
        targetType: "bank_statement_transaction",
        targetId: updated.id,
        metadata: { journalEntryId: postedJournal.id, counterpartAccountId: counterpart.id },
      },
      tx
    );

    return { transaction: updated, journalEntry: postedJournal };
  });
}
