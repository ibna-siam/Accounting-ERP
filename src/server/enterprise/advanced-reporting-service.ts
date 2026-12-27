import "server-only";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  accounts,
  auditLogs,
  complianceChecklists,
  expenseClaims,
  invoices,
  journalEntries,
  journalLines,
  payrollRuns,
  retentionPolicies,
  supplierBills,
} from "@/lib/db/schema";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { computeDeterministicCashForecast } from "./engine";

export async function getAdvancedFinancialOverview(companyId: string) {
  const db = getDb();
  const [catSums, invDue, billDue, payrollDue, checklists, policies] = await Promise.all([
    db
      .select({
        category: accounts.category,
        debits: sql<string>`COALESCE(SUM(${journalLines.debitAmount}), 0)`,
        credits: sql<string>`COALESCE(SUM(${journalLines.creditAmount}), 0)`,
      })
      .from(journalLines)
      .innerJoin(journalEntries, eq(journalLines.journalEntryId, journalEntries.id))
      .innerJoin(accounts, eq(journalLines.accountId, accounts.id))
      .where(
        and(
          eq(journalEntries.companyId, companyId),
          inArray(journalEntries.status, ["POSTED", "REVERSED"])
        )
      )
      .groupBy(accounts.category),
    db
      .select({ total: sql<string>`COALESCE(SUM(${invoices.outstandingBalance}), 0)` })
      .from(invoices)
      .where(
        and(
          eq(invoices.companyId, companyId),
          inArray(invoices.status, ["ISSUED", "PARTIALLY_PAID"])
        )
      ),
    db
      .select({ total: sql<string>`COALESCE(SUM(${supplierBills.outstandingBalance}), 0)` })
      .from(supplierBills)
      .where(
        and(
          eq(supplierBills.companyId, companyId),
          inArray(supplierBills.status, ["ISSUED", "PARTIALLY_PAID"])
        )
      ),
    db
      .select({ total: sql<string>`COALESCE(SUM(${payrollRuns.totalNetPay}), 0)` })
      .from(payrollRuns)
      .where(and(eq(payrollRuns.companyId, companyId), eq(payrollRuns.status, "FINALIZED"))),
    db
      .select()
      .from(complianceChecklists)
      .where(eq(complianceChecklists.companyId, companyId))
      .orderBy(desc(complianceChecklists.periodKey)),
    db.select().from(retentionPolicies).where(eq(retentionPolicies.companyId, companyId)),
  ]);

  const map = new Map(catSums.map((s) => [s.category, s]));
  const assetNet = toDecimal(map.get("ASSET")?.debits ?? 0).minus(
    toDecimal(map.get("ASSET")?.credits ?? 0)
  );
  const incomeNet = toDecimal(map.get("INCOME")?.credits ?? 0).minus(
    toDecimal(map.get("INCOME")?.debits ?? 0)
  );
  const expenseNet = toDecimal(map.get("EXPENSE")?.debits ?? 0).minus(
    toDecimal(map.get("EXPENSE")?.credits ?? 0)
  );

  const forecast = computeDeterministicCashForecast({
    openingCash: assetNet,
    expectedReceivables: invDue[0]?.total ?? 0,
    expectedPayables: billDue[0]?.total ?? 0,
    upcomingPayroll: payrollDue[0]?.total ?? 0,
  });

  const [expenseCountRow] = await db
    .select({ c: sql<number>`count(*)::int` })
    .from(expenseClaims)
    .where(eq(expenseClaims.companyId, companyId));

  return {
    summary: {
      totalAssets: toFixedMoney4(assetNet),
      totalIncome: toFixedMoney4(incomeNet),
      totalExpenses: toFixedMoney4(expenseNet),
      netIncome: toFixedMoney4(incomeNet.minus(expenseNet)),
      expenseClaimsCount: expenseCountRow?.c ?? 0,
    },
    cashFlowForecast: forecast,
    checklists,
    retentionPolicies: policies,
  };
}

export async function listAuditTrail(params: {
  organizationId: string;
  companyId?: string;
  limit?: number;
}) {
  const conds = [eq(auditLogs.organizationId, params.organizationId)];
  if (params.companyId) conds.push(eq(auditLogs.companyId, params.companyId));

  return getDb()
    .select()
    .from(auditLogs)
    .where(and(...conds))
    .orderBy(desc(auditLogs.createdAt))
    .limit(Math.min(params.limit ?? 100, 300));
}

export async function upsertComplianceChecklistItem(params: {
  companyId: string;
  actorUserId: string;
  periodKey: string;
  itemCode: string;
  title: string;
  category?: "PERIOD_CLOSE" | "TAX" | "PAYROLL" | "AUDIT";
  status?: "PENDING" | "COMPLETE" | "NOT_APPLICABLE";
  evidenceReference?: string | null;
}) {
  const [created] = await getDb()
    .insert(complianceChecklists)
    .values({
      companyId: params.companyId,
      periodKey: params.periodKey.trim().toUpperCase(),
      itemCode: params.itemCode.trim().toUpperCase(),
      title: params.title.trim(),
      category: params.category ?? "PERIOD_CLOSE",
      status: params.status ?? "PENDING",
      evidenceReference: params.evidenceReference?.trim() ?? null,
      ...(params.status === "COMPLETE"
        ? { completedByUserId: params.actorUserId, completedAt: new Date() }
        : {}),
    })
    .onConflictDoNothing()
    .returning();
  return created ?? null;
}

export async function upsertRetentionPolicy(params: {
  companyId: string;
  actorUserId: string;
  documentType: string;
  retentionYears: number;
  notes?: string | null;
}) {
  const [created] = await getDb()
    .insert(retentionPolicies)
    .values({
      companyId: params.companyId,
      documentType: params.documentType.trim().toUpperCase(),
      retentionYears: params.retentionYears,
      notes: params.notes?.trim() ?? null,
      updatedByUserId: params.actorUserId,
    })
    .onConflictDoNothing()
    .returning();
  return created ?? null;
}
