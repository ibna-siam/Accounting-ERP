import "server-only";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { getPurchaseOrderDetail } from "./orders-receipts-service";

export async function renderPurchaseOrderPdfBytes(params: {
  companyId: string;
  companyName: string;
  poId: string;
}): Promise<{ filename: string; bytes: Uint8Array }> {
  const detail = await getPurchaseOrderDetail({ companyId: params.companyId, poId: params.poId });
  const { po, supplierName, lines } = detail;

  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595.28, 841.89]); // A4
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  let y = 790;
  page.drawText(params.companyName, { x: 50, y, size: 16, font: bold, color: rgb(0.08, 0.11, 0.18) });
  page.drawText("PURCHASE ORDER", { x: 385, y, size: 16, font: bold, color: rgb(0.31, 0.43, 0.96) });
  y -= 26;

  page.drawText(`PO #: ${po.poNumber} (Rev ${po.revisionNumber})`, { x: 50, y, size: 10, font: bold });
  page.drawText(`Order Date: ${po.orderDate}`, { x: 380, y, size: 10, font });
  y -= 16;
  page.drawText(`Supplier: ${supplierName}`, { x: 50, y, size: 10, font });
  page.drawText(`Status: ${po.status}`, { x: 380, y, size: 10, font });
  if (po.expectedDeliveryDate) {
    y -= 16;
    page.drawText(`Expected Delivery: ${po.expectedDeliveryDate}`, { x: 380, y, size: 9, font });
  }
  y -= 28;

  page.drawText("Description", { x: 50, y, size: 9, font: bold });
  page.drawText("Qty", { x: 325, y, size: 9, font: bold });
  page.drawText("Unit Price", { x: 390, y, size: 9, font: bold });
  page.drawText("Line Total", { x: 475, y, size: 9, font: bold });
  y -= 14;

  for (const line of lines) {
    if (y < 120) break;
    page.drawText(line.description.slice(0, 48), { x: 50, y, size: 9, font });
    page.drawText(`${Number(line.quantityOrdered).toFixed(2)} ${line.unitCode}`, { x: 315, y, size: 9, font });
    page.drawText(Number(line.unitPrice).toFixed(2), { x: 390, y, size: 9, font });
    page.drawText(`${po.currencyCode} ${Number(line.lineTotal).toFixed(2)}`, { x: 470, y, size: 9, font });
    y -= 16;
  }

  y -= 20;
  page.drawText(`Subtotal: ${po.currencyCode} ${Number(po.subtotal).toFixed(2)}`, { x: 365, y, size: 10, font });
  y -= 15;
  page.drawText(`Discount: ${po.currencyCode} ${Number(po.discountTotal).toFixed(2)}`, { x: 365, y, size: 10, font });
  y -= 15;
  page.drawText(`Tax: ${po.currencyCode} ${Number(po.taxTotal).toFixed(2)}`, { x: 365, y, size: 10, font });
  y -= 15;
  page.drawText(`Shipping: ${po.currencyCode} ${Number(po.shippingCharge).toFixed(2)}`, { x: 365, y, size: 10, font });
  y -= 18;
  page.drawText(`PO Total: ${po.currencyCode} ${Number(po.totalAmount).toFixed(2)}`, { x: 365, y, size: 11, font: bold });

  if (po.terms) {
    y -= 28;
    page.drawText(`Terms: ${po.terms.slice(0, 120)}`, { x: 50, y, size: 9, font });
  }

  const bytes = await pdf.save();
  return { filename: `${po.poNumber}-rev${po.revisionNumber}.pdf`, bytes };
}
