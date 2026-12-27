import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { invoices, journalEntries, journalLines } from "@/lib/db/schema";
import { Decimal, toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { classifyAgingBucket, type AgingBucket } from "./calculations";
import { getOrInitSalesSettings } from "./settings-service";

export async function getAccountsReceivableSummary(params: {
  companyId: string;
  asOfDate?: string;
}) {
  const db = getDb();
  const asOfDate = params.asOfDate ?? new Date().toISOString().slice(0, 10);

  const openInvoices = await db
    .select()
    .from(invoices)
    .where(
      and(
        eq(invoices.companyId, params.companyId),
        inArray(invoices.status, ["ISSUED", "PARTIALLY_PAID"])
      )
    );

  const buckets: Record<AgingBucket, Decimal> = {
    CURRENT: toDecimal(0),
    DAYS_1_30: toDecimal(0),
    DAYS_31_60: toDecimal(0),
    DAYS_61_90: toDecimal(0),
    DAYS_90_PLUS: toDecimal(0),
  };

  let totalOutstanding = toDecimal(0);
  let totalOverdue = toDecimal(0);

  const customerMap = new Map<
    string,
    { customerId: string; customerName: string; invoiceCount: number; outstanding: Decimal; overdue: Decimal }
  >();

  const enrichedInvoices = openInvoices
    .filter((inv) => toDecimal(inv.outstandingBalance).gt(0))
    .map((inv) => {
      const bal = toDecimal(inv.outstandingBalance);
      const aging = classifyAgingBucket(inv.dueDate, asOfDate);
      buckets[aging.bucket] = buckets[aging.bucket].plus(bal);
      totalOutstanding = totalOutstanding.plus(bal);
      if (aging.daysOverdue > 0) totalOverdue = totalOverdue.plus(bal);

      const custName = String(inv.customerSnapshot?.displayName ?? "Customer");
      const entry = customerMap.get(inv.customerId) ?? {
        customerId: inv.customerId,
        customerName: custName,
        invoiceCount: 0,
        outstanding: toDecimal(0),
        overdue: toDecimal(0),
      };
      entry.invoiceCount += 1;
      entry.outstanding = entry.outstanding.plus(bal);
      if (aging.daysOverdue > 0) entry.overdue = entry.overdue.plus(bal);
      customerMap.set(inv.customerId, entry);

      return {
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        customerId: inv.customerId,
        customerName: custName,
        issueDate: inv.issueDate,
        dueDate: inv.dueDate,
        total: inv.total,
        outstandingBalance: inv.outstandingBalance,
        agingBucket: aging.bucket,
        daysOverdue: aging.daysOverdue,
      };
    });

  // Reconcile against General Ledger AR Control Account
  const settings = await getOrInitSalesSettings(params.companyId);
  let glArBalance = toDecimal(0);
  if (settings.defaultArAccountId) {
    const arLines = await db
      .select({ debit: journalLines.debitAmount, credit: journalLines.creditAmount })
      .from(journalLines)
      .innerJoin(journalEntries, eq(journalLines.journalEntryId, journalEntries.id))
      .where(
        and(
          eq(journalLines.companyId, params.companyId),
          eq(journalLines.accountId, settings.defaultArAccountId),
          inArray(journalEntries.status, ["POSTED", "REVERSED"])
        )
      );
    for (const l of arLines) {
      glArBalance = glArBalance.plus(toDecimal(l.debit)).minus(toDecimal(l.credit));
    }
  }

  return {
    asOfDate,
    paymentAllocationEnabled: true, // Activated in Phase 8 via shared payment & allocation engine
    totalOutstanding: toFixedMoney4(totalOutstanding),
    totalOverdue: toFixedMoney4(totalOverdue),
    agingBuckets: {
      CURRENT: toFixedMoney4(buckets.CURRENT),
      DAYS_1_30: toFixedMoney4(buckets.DAYS_1_30),
      DAYS_31_60: toFixedMoney4(buckets.DAYS_31_60),
      DAYS_61_90: toFixedMoney4(buckets.DAYS_61_90),
      DAYS_90_PLUS: toFixedMoney4(buckets.DAYS_90_PLUS),
    },
    reconciliation: {
      arControlAccountId: settings.defaultArAccountId,
      subLedgerTotal: toFixedMoney4(totalOutstanding),
      generalLedgerBalance: toFixedMoney4(glArBalance),
      variance: toFixedMoney4(totalOutstanding.minus(glArBalance)),
      isReconciled: totalOutstanding.toDecimalPlaces(4).equals(glArBalance.toDecimalPlaces(4)),
    },
    customers: Array.from(customerMap.values()).map((c) => ({
      customerId: c.customerId,
      customerName: c.customerName,
      invoiceCount: c.invoiceCount,
      outstanding: toFixedMoney4(c.outstanding),
      overdue: toFixedMoney4(c.overdue),
    })),
    openInvoices: enrichedInvoices,
  };
}
