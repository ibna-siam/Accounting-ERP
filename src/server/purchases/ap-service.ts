import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { journalEntries, journalLines, supplierBills } from "@/lib/db/schema";
import { Decimal, toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { classifyAgingBucket, type AgingBucket } from "@/server/sales/calculations";
import { getOrInitPurchaseSettings } from "./settings-service";

export async function getAccountsPayableSummary(params: {
  companyId: string;
  asOfDate?: string;
  supplierId?: string;
}) {
  const db = getDb();
  const asOfDate = params.asOfDate ?? new Date().toISOString().slice(0, 10);

  const allBills = await db
    .select()
    .from(supplierBills)
    .where(eq(supplierBills.companyId, params.companyId));

  const filteredBills = params.supplierId
    ? allBills.filter((b) => b.supplierId === params.supplierId)
    : allBills;

  const openBills = filteredBills.filter(
    (b) => (b.status === "ISSUED" || b.status === "PARTIALLY_PAID") && toDecimal(b.outstandingBalance).gt(0)
  );
  const partiallyPaidCount = filteredBills.filter((b) => b.status === "PARTIALLY_PAID").length;
  const paidCount = filteredBills.filter((b) => b.status === "PAID").length;

  const buckets: Record<AgingBucket, Decimal> = {
    CURRENT: toDecimal(0),
    DAYS_1_30: toDecimal(0),
    DAYS_31_60: toDecimal(0),
    DAYS_61_90: toDecimal(0),
    DAYS_90_PLUS: toDecimal(0),
  };

  let totalOutstanding = toDecimal(0);
  let totalOverdue = toDecimal(0);

  const supplierMap = new Map<
    string,
    { supplierId: string; supplierName: string; billCount: number; outstanding: Decimal; overdue: Decimal }
  >();

  const enrichedBills = openBills.map((bill) => {
    const bal = toDecimal(bill.outstandingBalance);
    const aging = classifyAgingBucket(bill.dueDate, asOfDate);
    buckets[aging.bucket] = buckets[aging.bucket].plus(bal);
    totalOutstanding = totalOutstanding.plus(bal);
    if (aging.daysOverdue > 0) totalOverdue = totalOverdue.plus(bal);

    const supName = String(bill.supplierSnapshot?.displayName ?? "Supplier");
    const entry = supplierMap.get(bill.supplierId) ?? {
      supplierId: bill.supplierId,
      supplierName: supName,
      billCount: 0,
      outstanding: toDecimal(0),
      overdue: toDecimal(0),
    };
    entry.billCount += 1;
    entry.outstanding = entry.outstanding.plus(bal);
    if (aging.daysOverdue > 0) entry.overdue = entry.overdue.plus(bal);
    supplierMap.set(bill.supplierId, entry);

    return {
      id: bill.id,
      billNumber: bill.billNumber,
      supplierInvoiceNumber: bill.supplierInvoiceNumber,
      supplierId: bill.supplierId,
      supplierName: supName,
      issueDate: bill.issueDate,
      dueDate: bill.dueDate,
      total: bill.total,
      amountPaid: bill.amountPaid,
      creditApplied: bill.creditApplied,
      outstandingBalance: bill.outstandingBalance,
      status: bill.status,
      agingBucket: aging.bucket,
      daysOverdue: aging.daysOverdue,
    };
  });

  // Reconcile against General Ledger AP Control Account (Liability normal balance: Credit - Debit)
  const settings = await getOrInitPurchaseSettings(params.companyId);
  let glApBalance = toDecimal(0);
  if (settings.defaultApAccountId) {
    const apLines = await db
      .select({ debit: journalLines.debitAmount, credit: journalLines.creditAmount })
      .from(journalLines)
      .innerJoin(journalEntries, eq(journalLines.journalEntryId, journalEntries.id))
      .where(
        and(
          eq(journalLines.companyId, params.companyId),
          eq(journalLines.accountId, settings.defaultApAccountId),
          inArray(journalEntries.status, ["POSTED", "REVERSED"])
        )
      );
    for (const l of apLines) {
      glApBalance = glApBalance.plus(toDecimal(l.credit)).minus(toDecimal(l.debit));
    }
  }

  return {
    asOfDate,
    totalOutstanding: toFixedMoney4(totalOutstanding),
    totalOverdue: toFixedMoney4(totalOverdue),
    partiallyPaidCount,
    paidCount,
    agingBuckets: {
      CURRENT: toFixedMoney4(buckets.CURRENT),
      DAYS_1_30: toFixedMoney4(buckets.DAYS_1_30),
      DAYS_31_60: toFixedMoney4(buckets.DAYS_31_60),
      DAYS_61_90: toFixedMoney4(buckets.DAYS_61_90),
      DAYS_90_PLUS: toFixedMoney4(buckets.DAYS_90_PLUS),
    },
    reconciliation: {
      apControlAccountId: settings.defaultApAccountId,
      subLedgerTotal: toFixedMoney4(totalOutstanding),
      generalLedgerBalance: toFixedMoney4(glApBalance),
      variance: toFixedMoney4(totalOutstanding.minus(glApBalance)),
      isReconciled: totalOutstanding.toDecimalPlaces(4).equals(glApBalance.toDecimalPlaces(4)),
    },
    suppliers: Array.from(supplierMap.values()).map((s) => ({
      supplierId: s.supplierId,
      supplierName: s.supplierName,
      billCount: s.billCount,
      outstanding: toFixedMoney4(s.outstanding),
      overdue: toFixedMoney4(s.overdue),
    })),
    openBills: enrichedBills,
  };
}
