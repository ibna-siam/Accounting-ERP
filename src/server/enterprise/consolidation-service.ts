import "server-only";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  accounts,
  companies,
  consolidationEliminations,
  consolidationGroupMembers,
  consolidationGroups,
  intercompanyTransactions,
  journalEntries,
  journalLines,
} from "@/lib/db/schema";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { recordAuditEvent } from "@/server/audit/service";
import { aggregateConsolidatedCategoryTotals } from "./engine";

export async function listConsolidationOverview(organizationId: string) {
  const db = getDb();
  const [groups, members, intercompany, eliminations, orgCompanies] = await Promise.all([
    db
      .select()
      .from(consolidationGroups)
      .where(eq(consolidationGroups.organizationId, organizationId))
      .orderBy(asc(consolidationGroups.code)),
    db.select().from(consolidationGroupMembers),
    db
      .select()
      .from(intercompanyTransactions)
      .where(eq(intercompanyTransactions.organizationId, organizationId))
      .orderBy(desc(intercompanyTransactions.transactionDate)),
    db
      .select()
      .from(consolidationEliminations)
      .where(eq(consolidationEliminations.organizationId, organizationId))
      .orderBy(desc(consolidationEliminations.createdAt)),
    db
      .select({
        id: companies.id,
        legalName: companies.legalName,
        displayName: companies.displayName,
        baseCurrency: companies.baseCurrency,
      })
      .from(companies)
      .where(eq(companies.organizationId, organizationId)),
  ]);

  const groupIds = new Set(groups.map((g) => g.id));
  return {
    groups,
    members: members.filter((m) => groupIds.has(m.groupId)),
    intercompany,
    eliminations,
    companies: orgCompanies,
  };
}

export async function createConsolidationGroup(params: {
  organizationId: string;
  actorUserId: string;
  code: string;
  name: string;
  reportingCurrency?: string;
  parentCompanyId?: string | null;
}) {
  const code = params.code.trim().toUpperCase();
  const [created] = await getDb()
    .insert(consolidationGroups)
    .values({
      organizationId: params.organizationId,
      code,
      name: params.name.trim(),
      reportingCurrency: (params.reportingCurrency ?? "USD").toUpperCase(),
      parentCompanyId: params.parentCompanyId ?? null,
      createdByUserId: params.actorUserId,
    })
    .returning();
  return created;
}

export async function addConsolidationMember(params: {
  organizationId: string;
  groupId: string;
  companyId: string;
  ownershipPercent?: string | number;
}) {
  const db = getDb();
  const [[group], [company]] = await Promise.all([
    db
      .select()
      .from(consolidationGroups)
      .where(
        and(
          eq(consolidationGroups.id, params.groupId),
          eq(consolidationGroups.organizationId, params.organizationId)
        )
      ),
    db
      .select()
      .from(companies)
      .where(
        and(eq(companies.id, params.companyId), eq(companies.organizationId, params.organizationId))
      ),
  ]);
  if (!group || !company) {
    throw new ValidationError("Consolidation group and company must belong to this organization.");
  }

  const [created] = await db
    .insert(consolidationGroupMembers)
    .values({
      groupId: group.id,
      companyId: company.id,
      ownershipPercent: toDecimal(params.ownershipPercent ?? 100).toFixed(4),
    })
    .onConflictDoNothing()
    .returning();
  if (!created) throw new ConflictError("Company is already included in this consolidation group.");
  return created;
}

export async function createIntercompanyTransaction(params: {
  organizationId: string;
  actorUserId: string;
  groupId?: string | null;
  referenceNumber: string;
  fromCompanyId: string;
  toCompanyId: string;
  transactionType: "INVOICE_BILL" | "LOAN" | "TRANSFER" | "JOURNAL";
  transactionDate: string;
  currencyCode?: string;
  amount: string | number;
  description: string;
}) {
  if (params.fromCompanyId === params.toCompanyId) {
    throw new ValidationError("Intercompany transaction must be between two distinct companies.");
  }
  const amt = toDecimal(params.amount);
  if (amt.lte(0)) throw new ValidationError("Amount must be greater than zero.");

  const [created] = await getDb()
    .insert(intercompanyTransactions)
    .values({
      organizationId: params.organizationId,
      groupId: params.groupId ?? null,
      referenceNumber: params.referenceNumber.trim().toUpperCase(),
      fromCompanyId: params.fromCompanyId,
      toCompanyId: params.toCompanyId,
      transactionType: params.transactionType,
      transactionDate: params.transactionDate,
      currencyCode: (params.currencyCode ?? "USD").toUpperCase(),
      amount: toFixedMoney4(amt),
      description: params.description.trim(),
      status: "DRAFT",
      createdByUserId: params.actorUserId,
    })
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    actorUserId: params.actorUserId,
    eventType: "intercompany.created",
    targetType: "intercompany_transaction",
    targetId: created.id,
    metadata: { referenceNumber: created.referenceNumber, amount: created.amount },
  });

  return created;
}

export async function approveIntercompanyTransaction(params: {
  organizationId: string;
  actorUserId: string;
  transactionId: string;
}) {
  const db = getDb();
  const [txRow] = await db
    .select()
    .from(intercompanyTransactions)
    .where(
      and(
        eq(intercompanyTransactions.id, params.transactionId),
        eq(intercompanyTransactions.organizationId, params.organizationId)
      )
    );
  if (!txRow) throw new NotFoundError("Intercompany transaction not found.");
  if (txRow.createdByUserId === params.actorUserId) {
    throw new ConflictError("Separation of duties: creator cannot approve their own intercompany transaction.");
  }

  const [updated] = await db
    .update(intercompanyTransactions)
    .set({ status: "APPROVED", approvedByUserId: params.actorUserId })
    .where(eq(intercompanyTransactions.id, txRow.id))
    .returning();
  return updated;
}

export async function recordConsolidationElimination(params: {
  organizationId: string;
  actorUserId: string;
  groupId: string;
  periodKey: string;
  eliminationType: "IC_AR_AP" | "IC_REVENUE_EXPENSE" | "TRANSLATION_RESERVE";
  accountCategory: "ASSET" | "LIABILITY" | "EQUITY" | "INCOME" | "EXPENSE";
  amount: string | number;
  description: string;
  sourceIntercompanyId?: string | null;
}) {
  const [created] = await getDb()
    .insert(consolidationEliminations)
    .values({
      organizationId: params.organizationId,
      groupId: params.groupId,
      periodKey: params.periodKey.trim().toUpperCase(),
      eliminationType: params.eliminationType,
      accountCategory: params.accountCategory,
      amount: toFixedMoney4(params.amount),
      description: params.description.trim(),
      sourceIntercompanyId: params.sourceIntercompanyId ?? null,
      createdByUserId: params.actorUserId,
    })
    .returning();
  return created;
}

/**
 * Generates read-only Consolidated Financial Statements (Trial Balance, P&L, Balance Sheet)
 * without mutating any subsidiary source ledger.
 */
export async function generateConsolidatedStatements(params: {
  organizationId: string;
  groupId: string;
  periodKey?: string;
}) {
  const db = getDb();
  const [group] = await db
    .select()
    .from(consolidationGroups)
    .where(
      and(
        eq(consolidationGroups.id, params.groupId),
        eq(consolidationGroups.organizationId, params.organizationId)
      )
    );
  if (!group) throw new NotFoundError("Consolidation group not found.");

  const members = await db
    .select()
    .from(consolidationGroupMembers)
    .where(
      and(
        eq(consolidationGroupMembers.groupId, group.id),
        eq(consolidationGroupMembers.isIncluded, true)
      )
    );

  const memberCompanyIds = members.map((m) => m.companyId);
  const memberContributions: Array<{
    companyId: string;
    assets: string;
    liabilities: string;
    equity: string;
    income: string;
    expenses: string;
    closingRate: string;
    averageRate: string;
  }> = [];

  for (const companyId of memberCompanyIds) {
    const sums = await db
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
      .groupBy(accounts.category);

    const cat = new Map(sums.map((s) => [s.category, s]));
    const net = (c: string, debitNormal: boolean) => {
      const row = cat.get(c);
      const d = toDecimal(row?.debits ?? 0);
      const cr = toDecimal(row?.credits ?? 0);
      return toFixedMoney4(debitNormal ? d.minus(cr) : cr.minus(d));
    };

    memberContributions.push({
      companyId,
      assets: net("ASSET", true),
      liabilities: net("LIABILITY", false),
      equity: net("EQUITY", false),
      income: net("INCOME", false),
      expenses: net("EXPENSE", true),
      closingRate: "1.00000000",
      averageRate: "1.00000000",
    });
  }

  const elimRows = await db
    .select()
    .from(consolidationEliminations)
    .where(
      and(
        eq(consolidationEliminations.groupId, group.id),
        ...(params.periodKey ? [eq(consolidationEliminations.periodKey, params.periodKey)] : [])
      )
    );

  const consolidated = aggregateConsolidatedCategoryTotals({
    memberBalances: memberContributions,
    eliminations: elimRows.map((e) => ({
      accountCategory: e.accountCategory,
      amount: e.amount,
    })),
  });

  return {
    group,
    periodKey: params.periodKey ?? "ALL",
    memberCount: memberCompanyIds.length,
    memberContributions,
    eliminationsApplied: elimRows,
    consolidated,
  };
}
