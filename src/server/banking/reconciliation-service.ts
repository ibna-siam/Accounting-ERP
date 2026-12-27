import "server-only";
import { and, desc, eq, gte, inArray, lte } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  bankAccounts,
  bankReconciliations,
  bankStatementTransactions,
  bankTransactionMatches,
  journalEntries,
  journalLines,
} from "@/lib/db/schema";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { recordAuditEvent } from "@/server/audit/service";
import { withTransaction } from "@/server/transactions/with-transaction";
import { computeLedgerBookBalance } from "./accounts-service";
import { calculateReconciliationSummary } from "./matching-engine";

export async function listReconciliations(companyId: string, bankAccountId?: string) {
  const rows = await getDb()
    .select()
    .from(bankReconciliations)
    .where(eq(bankReconciliations.companyId, companyId))
    .orderBy(desc(bankReconciliations.statementEndDate), desc(bankReconciliations.createdAt));

  return bankAccountId ? rows.filter((r) => r.bankAccountId === bankAccountId) : rows;
}

export async function createReconciliationSession(params: {
  organizationId: string;
  companyId: string;
  bankAccountId: string;
  statementStartDate: string;
  statementEndDate: string;
  statementOpeningBalance?: string | number;
  statementClosingBalance: string | number;
  actorUserId: string;
}) {
  if (params.statementEndDate < params.statementStartDate) {
    throw new ValidationError("Statement end date cannot precede start date.");
  }

  const db = getDb();
  const [bankAcc] = await db
    .select()
    .from(bankAccounts)
    .where(and(eq(bankAccounts.id, params.bankAccountId), eq(bankAccounts.companyId, params.companyId)));
  if (!bankAcc) throw new NotFoundError("Bank account not found in this company.");

  const bookOpening = await computeLedgerBookBalance({
    companyId: params.companyId,
    ledgerAccountId: bankAcc.linkedAccountId,
    asOfDate: params.statementStartDate,
  });
  const bookClosing = await computeLedgerBookBalance({
    companyId: params.companyId,
    ledgerAccountId: bankAcc.linkedAccountId,
    asOfDate: params.statementEndDate,
  });

  const [created] = await db
    .insert(bankReconciliations)
    .values({
      companyId: params.companyId,
      bankAccountId: bankAcc.id,
      statementStartDate: params.statementStartDate,
      statementEndDate: params.statementEndDate,
      statementOpeningBalance: toFixedMoney4(toDecimal(params.statementOpeningBalance ?? 0)),
      statementClosingBalance: toFixedMoney4(toDecimal(params.statementClosingBalance)),
      bookOpeningBalance: bookOpening,
      bookClosingBalance: bookClosing,
      reconciliationDifference: toFixedMoney4(
        toDecimal(params.statementClosingBalance).minus(toDecimal(bookClosing))
      ),
      status: "IN_PROGRESS",
      createdByUserId: params.actorUserId,
    })
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "bank_reconciliation.created",
    targetType: "bank_reconciliation",
    targetId: created.id,
    metadata: {
      bankAccountId: bankAcc.id,
      statementEndDate: created.statementEndDate,
      statementClosingBalance: created.statementClosingBalance,
    },
  });

  return created;
}

export async function getReconciliationWorkspace(params: {
  companyId: string;
  reconciliationId: string;
}) {
  const db = getDb();
  const [session] = await db
    .select()
    .from(bankReconciliations)
    .where(and(eq(bankReconciliations.id, params.reconciliationId), eq(bankReconciliations.companyId, params.companyId)));
  if (!session) throw new NotFoundError("Reconciliation session not found.");

  const [bankAcc] = await db
    .select()
    .from(bankAccounts)
    .where(eq(bankAccounts.id, session.bankAccountId));

  const bookClosingBalance = await computeLedgerBookBalance({
    companyId: params.companyId,
    ledgerAccountId: bankAcc.linkedAccountId,
    asOfDate: session.statementEndDate,
  });

  const stmtRows = await db
    .select()
    .from(bankStatementTransactions)
    .where(
      and(
        eq(bankStatementTransactions.companyId, params.companyId),
        eq(bankStatementTransactions.bankAccountId, bankAcc.id),
        gte(bankStatementTransactions.transactionDate, session.statementStartDate),
        lte(bankStatementTransactions.transactionDate, session.statementEndDate)
      )
    )
    .orderBy(desc(bankStatementTransactions.transactionDate));

  const activeMatches = await db
    .select()
    .from(bankTransactionMatches)
    .where(
      and(
        eq(bankTransactionMatches.companyId, params.companyId),
        eq(bankTransactionMatches.bankAccountId, bankAcc.id),
        eq(bankTransactionMatches.status, "ACTIVE")
      )
    );
  const matchedJournalLineIds = new Set(activeMatches.map((m) => m.journalLineId));

  // Unmatched book transactions up to statementEndDate -> Deposits in Transit (+) & Outstanding Payments (-)
  const allBookLines = await db
    .select({
      journalLineId: journalLines.id,
      journalEntryId: journalEntries.id,
      journalNumber: journalEntries.journalNumber,
      transactionDate: journalEntries.transactionDate,
      description: journalLines.description,
      debitAmount: journalLines.debitAmount,
      creditAmount: journalLines.creditAmount,
    })
    .from(journalLines)
    .innerJoin(journalEntries, eq(journalLines.journalEntryId, journalEntries.id))
    .where(
      and(
        eq(journalLines.companyId, params.companyId),
        eq(journalLines.accountId, bankAcc.linkedAccountId),
        inArray(journalEntries.status, ["POSTED", "REVERSED"]),
        lte(journalEntries.transactionDate, session.statementEndDate)
      )
    );

  let depositsInTransit = toDecimal(0);
  let outstandingPayments = toDecimal(0);
  const unmatchedBookItems: Array<{
    journalLineId: string;
    journalNumber: string;
    transactionDate: string;
    description: string;
    signedAmount: string;
    classification: "DEPOSIT_IN_TRANSIT" | "OUTSTANDING_PAYMENT";
  }> = [];

  for (const l of allBookLines) {
    if (matchedJournalLineIds.has(l.journalLineId)) continue;
    const signed = toDecimal(l.debitAmount).minus(toDecimal(l.creditAmount));
    if (signed.isZero()) continue;
    if (signed.gt(0)) {
      depositsInTransit = depositsInTransit.plus(signed);
      unmatchedBookItems.push({
        journalLineId: l.journalLineId,
        journalNumber: `JE-${l.journalNumber}`,
        transactionDate: l.transactionDate,
        description: l.description ?? "",
        signedAmount: toFixedMoney4(signed),
        classification: "DEPOSIT_IN_TRANSIT",
      });
    } else {
      outstandingPayments = outstandingPayments.plus(signed.abs());
      unmatchedBookItems.push({
        journalLineId: l.journalLineId,
        journalNumber: `JE-${l.journalNumber}`,
        transactionDate: l.transactionDate,
        description: l.description ?? "",
        signedAmount: toFixedMoney4(signed),
        classification: "OUTSTANDING_PAYMENT",
      });
    }
  }

  const summary = calculateReconciliationSummary({
    statementClosingBalance: session.statementClosingBalance,
    bookClosingBalance,
    depositsInTransit: toFixedMoney4(depositsInTransit),
    outstandingPayments: toFixedMoney4(outstandingPayments),
  });

  return {
    session,
    bankAccount: bankAcc,
    summary,
    statementTransactions: stmtRows,
    matchedCount: stmtRows.filter((r) => r.matchingStatus === "MATCHED").length,
    unmatchedStatementCount: stmtRows.filter((r) => r.matchingStatus === "UNMATCHED" || r.matchingStatus === "NEEDS_REVIEW").length,
    unmatchedBookItems,
  };
}

export async function completeReconciliation(params: {
  organizationId: string;
  companyId: string;
  reconciliationId: string;
  actorUserId: string;
}) {
  const workspace = await getReconciliationWorkspace({
    companyId: params.companyId,
    reconciliationId: params.reconciliationId,
  });

  if (workspace.session.status === "RECONCILED") {
    throw new ConflictError("Reconciliation session is already completed.");
  }
  if (!workspace.summary.isBalanced) {
    throw new ValidationError(
      `Cannot complete reconciliation with non-zero difference (${workspace.summary.reconciliationDifference}).`
    );
  }
  if (workspace.unmatchedStatementCount > 0) {
    throw new ValidationError(
      `Cannot complete reconciliation while ${workspace.unmatchedStatementCount} statement transaction(s) remain unmatched.`
    );
  }

  return withTransaction(async (tx) => {
    const matchedIds = workspace.statementTransactions
      .filter((r) => r.matchingStatus === "MATCHED")
      .map((r) => r.id);

    if (matchedIds.length > 0) {
      await tx
        .update(bankStatementTransactions)
        .set({
          reconciliationStatus: "RECONCILED",
          reconciliationId: workspace.session.id,
          updatedAt: new Date(),
        })
        .where(inArray(bankStatementTransactions.id, matchedIds));
    }

    const [completed] = await tx
      .update(bankReconciliations)
      .set({
        bookClosingBalance: workspace.summary.bookClosingBalance,
        reconciliationDifference: workspace.summary.reconciliationDifference,
        status: "RECONCILED",
        completedByUserId: params.actorUserId,
        completedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(bankReconciliations.id, workspace.session.id))
      .returning();

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "bank_reconciliation.completed",
        targetType: "bank_reconciliation",
        targetId: completed.id,
        metadata: {
          statementClosingBalance: completed.statementClosingBalance,
          bookClosingBalance: completed.bookClosingBalance,
          matchedCount: matchedIds.length,
        },
      },
      tx
    );

    return completed;
  });
}

export async function reopenReconciliation(params: {
  organizationId: string;
  companyId: string;
  reconciliationId: string;
  actorUserId: string;
  reason: string;
}) {
  return withTransaction(async (tx) => {
    const [session] = await tx
      .select()
      .from(bankReconciliations)
      .where(
        and(eq(bankReconciliations.id, params.reconciliationId), eq(bankReconciliations.companyId, params.companyId))
      )
      .for("update");
    if (!session) throw new NotFoundError("Reconciliation session not found.");
    if (session.status !== "RECONCILED") {
      throw new ConflictError("Only completed reconciliations can be reopened.");
    }

    await tx
      .update(bankStatementTransactions)
      .set({ reconciliationStatus: "UNRECONCILED", updatedAt: new Date() })
      .where(eq(bankStatementTransactions.reconciliationId, session.id));

    const [reopened] = await tx
      .update(bankReconciliations)
      .set({
        status: "REOPENED",
        reopenedByUserId: params.actorUserId,
        reopenedAt: new Date(),
        reopenedReason: params.reason.trim(),
        updatedAt: new Date(),
      })
      .where(eq(bankReconciliations.id, session.id))
      .returning();

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "bank_reconciliation.reopened",
        targetType: "bank_reconciliation",
        targetId: reopened.id,
        metadata: { reason: params.reason },
      },
      tx
    );

    return reopened;
  });
}
