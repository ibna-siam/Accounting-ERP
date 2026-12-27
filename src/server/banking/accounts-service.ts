import "server-only";
import { and, desc, eq, inArray, lte } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  accounts,
  bankAccounts,
  bankReconciliations,
  bankStatementTransactions,
  journalEntries,
  journalLines,
  type BankAccountType,
} from "@/lib/db/schema";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { recordAuditEvent } from "@/server/audit/service";
import { withTransaction } from "@/server/transactions/with-transaction";
import { maskAccountNumber } from "./csv-parser";

const DISALLOWED_CONTROL_SYSTEM_CODES = new Set(["AR_CONTROL", "AP_CONTROL"]);

export async function computeLedgerBookBalance(params: {
  companyId: string;
  ledgerAccountId: string;
  asOfDate?: string;
}): Promise<string> {
  const db = getDb();
  const conditions = [
    eq(journalLines.companyId, params.companyId),
    eq(journalLines.accountId, params.ledgerAccountId),
    inArray(journalEntries.status, ["POSTED", "REVERSED"]),
  ];
  if (params.asOfDate) {
    conditions.push(lte(journalEntries.transactionDate, params.asOfDate));
  }

  const rows = await db
    .select({ debit: journalLines.debitAmount, credit: journalLines.creditAmount })
    .from(journalLines)
    .innerJoin(journalEntries, eq(journalLines.journalEntryId, journalEntries.id))
    .where(and(...conditions));

  let bal = toDecimal(0);
  for (const r of rows) {
    bal = bal.plus(toDecimal(r.debit)).minus(toDecimal(r.credit));
  }
  return toFixedMoney4(bal);
}

export async function listBankAccounts(companyId: string) {
  const db = getDb();
  const rows = await db
    .select()
    .from(bankAccounts)
    .where(eq(bankAccounts.companyId, companyId))
    .orderBy(desc(bankAccounts.createdAt));

  return Promise.all(
    rows.map(async (b) => {
      const bookBalance = await computeLedgerBookBalance({
        companyId,
        ledgerAccountId: b.linkedAccountId,
      });
      const [latestRecon] = await db
        .select({
          statementClosingBalance: bankReconciliations.statementClosingBalance,
          statementEndDate: bankReconciliations.statementEndDate,
          status: bankReconciliations.status,
        })
        .from(bankReconciliations)
        .where(and(eq(bankReconciliations.companyId, companyId), eq(bankReconciliations.bankAccountId, b.id)))
        .orderBy(desc(bankReconciliations.statementEndDate))
        .limit(1);

      return {
        ...b,
        bookBalance,
        latestStatementBalance: latestRecon?.statementClosingBalance ?? null,
        latestStatementDate: latestRecon?.statementEndDate ?? null,
      };
    })
  );
}

export async function getBankAccountDetail(params: { companyId: string; bankAccountId: string }) {
  const db = getDb();
  const [account] = await db
    .select()
    .from(bankAccounts)
    .where(and(eq(bankAccounts.id, params.bankAccountId), eq(bankAccounts.companyId, params.companyId)));
  if (!account) throw new NotFoundError("Bank account not found in this company.");

  const bookBalance = await computeLedgerBookBalance({
    companyId: params.companyId,
    ledgerAccountId: account.linkedAccountId,
  });

  const statementTransactions = await db
    .select()
    .from(bankStatementTransactions)
    .where(
      and(
        eq(bankStatementTransactions.companyId, params.companyId),
        eq(bankStatementTransactions.bankAccountId, account.id)
      )
    )
    .orderBy(desc(bankStatementTransactions.transactionDate), desc(bankStatementTransactions.createdAt))
    .limit(100);

  return { ...account, bookBalance, statementTransactions };
}

export async function createBankAccount(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  linkedAccountId: string;
  accountName: string;
  bankName: string;
  accountHolderName?: string | null;
  accountNumber?: string | null;
  branchName?: string | null;
  routingNumber?: string | null;
  accountType?: BankAccountType;
  currencyCode?: string;
  openingBalance?: string | number;
  openingBalanceDate?: string | null;
  notes?: string | null;
}) {
  return withTransaction(async (tx) => {
    const [coa] = await tx
      .select()
      .from(accounts)
      .where(and(eq(accounts.id, params.linkedAccountId), eq(accounts.companyId, params.companyId)));

    if (!coa) throw new ValidationError("Linked Chart of Accounts account does not belong to this company.");
    if (coa.status !== "ACTIVE" || !coa.isPostable) {
      throw new ValidationError("Linked Chart of Accounts account must be active and postable.");
    }
    if (coa.category !== "ASSET") {
      throw new ValidationError("Linked bank/cash account must have ASSET classification.");
    }
    if (coa.systemCode && DISALLOWED_CONTROL_SYSTEM_CODES.has(coa.systemCode)) {
      throw new ValidationError("Cannot link a bank account to an AR or AP control account.");
    }

    const [dup] = await tx
      .select({ id: bankAccounts.id })
      .from(bankAccounts)
      .where(and(eq(bankAccounts.companyId, params.companyId), eq(bankAccounts.linkedAccountId, coa.id)));
    if (dup) {
      throw new ConflictError("This Chart of Accounts ledger account is already linked to another bank account.");
    }

    const acctMask = maskAccountNumber(params.accountNumber);
    const routingMask = maskAccountNumber(params.routingNumber);

    const [created] = await tx
      .insert(bankAccounts)
      .values({
        companyId: params.companyId,
        linkedAccountId: coa.id,
        accountName: params.accountName.trim(),
        bankName: params.bankName.trim(),
        accountHolderName: params.accountHolderName?.trim() || null,
        accountNumberMasked: acctMask.masked,
        accountNumberLast4: acctMask.last4,
        branchName: params.branchName?.trim() || null,
        routingNumberMasked: routingMask.masked,
        accountType: params.accountType ?? "CHECKING",
        currencyCode: (params.currencyCode ?? "USD").toUpperCase(),
        openingBalance: toFixedMoney4(toDecimal(params.openingBalance ?? 0)),
        openingBalanceDate: params.openingBalanceDate ?? null,
        status: "ACTIVE",
        notes: params.notes ?? null,
        createdByUserId: params.actorUserId,
      })
      .returning();

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "bank_account.created",
        targetType: "bank_account",
        targetId: created.id,
        metadata: {
          accountName: created.accountName,
          bankName: created.bankName,
          accountNumberLast4: created.accountNumberLast4,
        },
      },
      tx
    );

    return created;
  });
}

export async function archiveBankAccount(params: {
  organizationId: string;
  companyId: string;
  bankAccountId: string;
  actorUserId: string;
}) {
  return withTransaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(bankAccounts)
      .where(and(eq(bankAccounts.id, params.bankAccountId), eq(bankAccounts.companyId, params.companyId)));
    if (!existing) throw new NotFoundError("Bank account not found.");

    const unreconciled = await tx
      .select({ id: bankStatementTransactions.id })
      .from(bankStatementTransactions)
      .where(
        and(
          eq(bankStatementTransactions.companyId, params.companyId),
          eq(bankStatementTransactions.bankAccountId, existing.id),
          eq(bankStatementTransactions.reconciliationStatus, "UNRECONCILED")
        )
      )
      .limit(1);

    if (unreconciled.length > 0) {
      throw new ConflictError("Cannot deactivate a bank account with unreconciled statement transactions.");
    }

    const [updated] = await tx
      .update(bankAccounts)
      .set({ status: "INACTIVE", updatedAt: new Date() })
      .where(eq(bankAccounts.id, existing.id))
      .returning();

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "bank_account.archived",
        targetType: "bank_account",
        targetId: updated.id,
      },
      tx
    );

    return updated;
  });
}

export async function getCashManagementSummary(companyId: string) {
  const accountsList = await listBankAccounts(companyId);
  let totalCashBookBalance = toDecimal(0);
  let totalBankBookBalance = toDecimal(0);

  for (const acc of accountsList) {
    if (acc.status !== "ACTIVE") continue;
    const bal = toDecimal(acc.bookBalance);
    if (acc.accountType === "CASH") {
      totalCashBookBalance = totalCashBookBalance.plus(bal);
    } else {
      totalBankBookBalance = totalBankBookBalance.plus(bal);
    }
  }

  return {
    totalCashBookBalance: toFixedMoney4(totalCashBookBalance),
    totalBankBookBalance: toFixedMoney4(totalBankBookBalance),
    totalCashAndBankPosition: toFixedMoney4(totalCashBookBalance.plus(totalBankBookBalance)),
    accounts: accountsList,
  };
}
