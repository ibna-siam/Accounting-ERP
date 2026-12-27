import "server-only";
import { desc, eq } from "drizzle-orm";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { getDb } from "@/lib/db";
import {
  contacts,
  creditNotes,
  customerRefunds,
  customerReturnLines,
  customerReturns,
  returnInspections,
  returnReceipts,
} from "@/lib/db/schema";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { getCustomerReturnDetail } from "./returns-service";

export async function getSalesReturnsReport(companyId: string) {
  const db = getDb();
  const [rmas, lines, receipts, inspections, refunds, cns] = await Promise.all([
    db.select().from(customerReturns).where(eq(customerReturns.companyId, companyId)),
    db.select().from(customerReturnLines).where(eq(customerReturnLines.companyId, companyId)),
    db.select().from(returnReceipts).where(eq(returnReceipts.companyId, companyId)),
    db.select().from(returnInspections).where(eq(returnInspections.companyId, companyId)),
    db
      .select({
        refund: customerRefunds,
        customerName: contacts.displayName,
      })
      .from(customerRefunds)
      .innerJoin(contacts, eq(customerRefunds.customerId, contacts.id))
      .where(eq(customerRefunds.companyId, companyId))
      .orderBy(desc(customerRefunds.createdAt)),
    db.select().from(creditNotes).where(eq(creditNotes.companyId, companyId)),
  ]);

  const cnMap = new Map(cns.map((c) => [c.id, c]));

  let totalNetCredit = toDecimal(0);
  let totalCreditNotesIssued = toDecimal(0);
  let totalRefunded = toDecimal(0);
  let restockedQty = toDecimal(0);
  let quarantinedQty = toDecimal(0);
  let damagedOrWrittenOffQty = toDecimal(0);

  const byReason: Record<string, number> = {};
  const byStatus: Record<string, number> = {};

  for (const r of rmas) {
    byStatus[r.status] = (byStatus[r.status] ?? 0) + 1;
    byReason[r.returnReason] = (byReason[r.returnReason] ?? 0) + 1;
    if (r.status !== "CANCELLED" && r.status !== "REJECTED") {
      totalNetCredit = totalNetCredit.plus(toDecimal(r.netCreditAmount));
    }
    if (r.creditNoteId) {
      const cn = cnMap.get(r.creditNoteId);
      if (cn && cn.status === "ISSUED") {
        totalCreditNotesIssued = totalCreditNotesIssued.plus(toDecimal(cn.total));
      }
    }
  }

  for (const l of lines) {
    restockedQty = restockedQty.plus(toDecimal(l.restockedQuantity));
    quarantinedQty = quarantinedQty.plus(toDecimal(l.quarantinedQuantity));
    damagedOrWrittenOffQty = damagedOrWrittenOffQty
      .plus(toDecimal(l.damagedQuantity))
      .plus(toDecimal(l.writtenOffQuantity));
  }

  for (const rf of refunds) {
    if (rf.refund.status === "PROCESSED") {
      totalRefunded = totalRefunded.plus(toDecimal(rf.refund.amount));
    }
  }

  return {
    summary: {
      totalReturns: rmas.length,
      pendingApprovals: (byStatus.SUBMITTED ?? 0) + (byStatus.UNDER_REVIEW ?? 0),
      awaitingReceipt: byStatus.AWAITING_RECEIPT ?? 0,
      receivedPendingInspection: (byStatus.RECEIVED ?? 0) + (byStatus.PARTIALLY_RECEIVED ?? 0),
      processedReturns: byStatus.PROCESSED ?? 0,
      totalReturnReceipts: receipts.length,
      totalInspections: inspections.length,
      pendingRefunds: refunds.filter((r) => r.refund.status === "PENDING_APPROVAL" || r.refund.status === "APPROVED").length,
      restockedQty: toFixedMoney4(restockedQty),
      quarantinedQty: toFixedMoney4(quarantinedQty),
      damagedOrWrittenOffQty: toFixedMoney4(damagedOrWrittenOffQty),
      totalAuthorizedCredit: toFixedMoney4(totalNetCredit),
      totalCreditNotesIssued: toFixedMoney4(totalCreditNotesIssued),
      totalRefundsProcessed: toFixedMoney4(totalRefunded),
    },
    reasonsBreakdown: Object.entries(byReason).map(([reason, count]) => ({ reason, count })),
    refunds,
  };
}

export async function renderSalesReturnPdf(params: {
  companyId: string;
  companyName: string;
  returnId: string;
  docType: "RMA_AUTHORIZATION" | "RETURN_RECEIPT" | "INSPECTION_REPORT" | "REFUND_CONFIRMATION";
}): Promise<{ filename: string; bytes: Uint8Array }> {
  const detail = await getCustomerReturnDetail({
    companyId: params.companyId,
    returnId: params.returnId,
  });
  const { customerReturn: rma, customerName, lines } = detail;

  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595.28, 841.89]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const titles: Record<typeof params.docType, string> = {
    RMA_AUTHORIZATION: "RETURN AUTHORIZATION (RMA)",
    RETURN_RECEIPT: "RETURN GOODS RECEIPT",
    INSPECTION_REPORT: "RETURN INSPECTION REPORT",
    REFUND_CONFIRMATION: "CUSTOMER REFUND CONFIRMATION",
  };

  let y = 790;
  page.drawText(params.companyName, { x: 50, y, size: 15, font: bold, color: rgb(0.08, 0.11, 0.18) });
  page.drawText(titles[params.docType], { x: 330, y, size: 13, font: bold, color: rgb(0.31, 0.43, 0.96) });
  y -= 26;

  page.drawText(`RMA #: ${rma.rmaNumber}`, { x: 50, y, size: 10, font: bold });
  page.drawText(`Request Date: ${rma.requestDate}`, { x: 380, y, size: 10, font });
  y -= 16;
  page.drawText(`Customer: ${customerName}`, { x: 50, y, size: 10, font });
  page.drawText(`Status: ${rma.status}`, { x: 380, y, size: 10, font });
  y -= 16;
  page.drawText(`Reason: ${rma.returnReason}`, { x: 50, y, size: 9, font });
  y -= 26;

  page.drawText("Item Description", { x: 50, y, size: 9, font: bold });
  page.drawText("Requested", { x: 295, y, size: 9, font: bold });
  page.drawText("Received", { x: 365, y, size: 9, font: bold });
  page.drawText("Restocked", { x: 430, y, size: 9, font: bold });
  page.drawText("Net Credit", { x: 495, y, size: 9, font: bold });
  y -= 14;

  for (const l of lines) {
    if (y < 120) break;
    page.drawText(l.description.slice(0, 42), { x: 50, y, size: 9, font });
    page.drawText(Number(l.requestedQuantity).toFixed(2), { x: 295, y, size: 9, font });
    page.drawText(Number(l.receivedQuantity).toFixed(2), { x: 365, y, size: 9, font });
    page.drawText(Number(l.restockedQuantity).toFixed(2), { x: 430, y, size: 9, font });
    page.drawText(`${rma.currencyCode} ${Number(l.lineNetCredit).toFixed(2)}`, { x: 490, y, size: 9, font });
    y -= 16;
  }

  y -= 20;
  page.drawText(`Restocking Fee: ${rma.currencyCode} ${Number(rma.restockingFeeAmount).toFixed(2)}`, { x: 365, y, size: 10, font });
  y -= 15;
  page.drawText(`Net Return Credit: ${rma.currencyCode} ${Number(rma.netCreditAmount).toFixed(2)}`, { x: 365, y, size: 11, font: bold });
  y -= 15;
  page.drawText(`Refunded to Date: ${rma.currencyCode} ${Number(rma.refundedAmount).toFixed(2)}`, { x: 365, y, size: 10, font });

  const bytes = await pdf.save();
  return { filename: `${rma.rmaNumber}-${params.docType.toLowerCase()}.pdf`, bytes };
}
