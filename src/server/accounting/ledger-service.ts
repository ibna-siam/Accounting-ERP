import "server-only";
import { and, asc, eq, gte, inArray, lte } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { accounts, journalEntries, journalLines } from "@/lib/db/schema";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";

export interface LedgerQueryParams {
  companyId: string;
  accountId?: string;
  dateFrom?: string;
  dateTo?: string;
  journalNumber?: number;
  reference?: string;
  sourceType?: string;
  page?: number;
  pageSize?: number;
}

export async function getGeneralLedger(params: LedgerQueryParams) {
  const db = getDb();
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 50));

  const conditions = [
    eq(journalEntries.companyId, params.companyId),
    inArray(journalEntries.status, ["POSTED", "REVERSED"]),
  ];

  if (params.dateFrom) conditions.push(gte(journalEntries.transactionDate, params.dateFrom));
  if (params.dateTo) conditions.push(lte(journalEntries.transactionDate, params.dateTo));
  if (params.journalNumber) conditions.push(eq(journalEntries.journalNumber, params.journalNumber));
  if (params.sourceType) conditions.push(eq(journalEntries.sourceType, params.sourceType));
  if (params.accountId) conditions.push(eq(journalLines.accountId, params.accountId));

  const rows = await db
    .select({
      lineId: journalLines.id,
      journalEntryId: journalEntries.id,
      journalNumber: journalEntries.journalNumber,
      transactionDate: journalEntries.transactionDate,
      referenceNumber: journalEntries.referenceNumber,
      sourceType: journalEntries.sourceType,
      entryDescription: journalEntries.description,
      lineDescription: journalLines.description,
      accountId: accounts.id,
      accountCode: accounts.code,
      accountName: accounts.name,
      normalBalance: accounts.normalBalance,
      debitAmount: journalLines.debitAmount,
      creditAmount: journalLines.creditAmount,
      status: journalEntries.status,
    })
    .from(journalLines)
    .innerJoin(journalEntries, eq(journalLines.journalEntryId, journalEntries.id))
    .innerJoin(accounts, eq(journalLines.accountId, accounts.id))
    .where(and(...conditions))
    .orderBy(asc(journalEntries.transactionDate), asc(journalEntries.journalNumber), asc(journalLines.lineSequence));

  const filtered = params.reference
    ? rows.filter((r) => r.referenceNumber?.toLowerCase().includes(params.reference!.toLowerCase()))
    : rows;

  // Compute exact decimal running balance (per account if accountId filtered, else net signed balance)
  let running = toDecimal(0);
  const enriched = filtered.map((r) => {
    const d = toDecimal(r.debitAmount);
    const c = toDecimal(r.creditAmount);
    if (params.accountId && r.normalBalance === "CREDIT") {
      running = running.plus(c).minus(d);
    } else {
      running = running.plus(d).minus(c);
    }
    return {
      ...r,
      runningBalance: toFixedMoney4(running),
    };
  });

  const totalCount = enriched.length;
  const paged = enriched.slice((page - 1) * pageSize, page * pageSize);

  return {
    items: paged,
    totalCount,
    page,
    pageSize,
    hasNextPage: page * pageSize < totalCount,
  };
}
