import "server-only";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { getSalesOrderDetail } from "./orders-service";

export async function renderSalesOrderDocumentPdf(params: {
  companyId: string;
  companyName: string;
  orderId: string;
  docType: "SALES_ORDER" | "PICKING_LIST" | "PACKING_SLIP" | "DELIVERY_NOTE";
}): Promise<{ filename: string; bytes: Uint8Array }> {
  const detail = await getSalesOrderDetail({ companyId: params.companyId, orderId: params.orderId });
  const { order, customerName, lines } = detail;

  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595.28, 841.89]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const titleMap: Record<typeof params.docType, string> = {
    SALES_ORDER: "SALES ORDER",
    PICKING_LIST: "PICKING LIST",
    PACKING_SLIP: "PACKING SLIP",
    DELIVERY_NOTE: "DELIVERY NOTE",
  };

  let y = 790;
  page.drawText(params.companyName, { x: 50, y, size: 16, font: bold, color: rgb(0.08, 0.11, 0.18) });
  page.drawText(titleMap[params.docType], { x: 385, y, size: 16, font: bold, color: rgb(0.31, 0.43, 0.96) });
  y -= 26;

  page.drawText(`Order #: ${order.orderNumber} (Rev ${order.amendmentNumber})`, { x: 50, y, size: 10, font: bold });
  page.drawText(`Order Date: ${order.orderDate}`, { x: 380, y, size: 10, font });
  y -= 16;
  page.drawText(`Customer: ${customerName}`, { x: 50, y, size: 10, font });
  page.drawText(`Status: ${order.status}`, { x: 380, y, size: 10, font });
  y -= 28;

  const showPrices = params.docType === "SALES_ORDER";
  page.drawText("Description", { x: 50, y, size: 9, font: bold });
  page.drawText("Ordered", { x: 310, y, size: 9, font: bold });
  page.drawText(showPrices ? "Unit Price" : "Shipped", { x: 390, y, size: 9, font: bold });
  page.drawText(showPrices ? "Line Total" : "Unit", { x: 475, y, size: 9, font: bold });
  y -= 14;

  for (const line of lines) {
    if (y < 120) break;
    page.drawText(line.description.slice(0, 46), { x: 50, y, size: 9, font });
    page.drawText(Number(line.quantityOrdered).toFixed(2), { x: 310, y, size: 9, font });
    page.drawText(
      showPrices ? Number(line.unitPrice).toFixed(2) : Number(line.quantityShipped).toFixed(2),
      { x: 390, y, size: 9, font }
    );
    page.drawText(
      showPrices ? `${order.currencyCode} ${Number(line.lineTotal).toFixed(2)}` : line.unitCode,
      { x: 470, y, size: 9, font }
    );
    y -= 16;
  }

  if (showPrices) {
    y -= 20;
    page.drawText(`Subtotal: ${order.currencyCode} ${Number(order.subtotal).toFixed(2)}`, { x: 365, y, size: 10, font });
    y -= 15;
    page.drawText(`Tax: ${order.currencyCode} ${Number(order.taxTotal).toFixed(2)}`, { x: 365, y, size: 10, font });
    y -= 15;
    page.drawText(`Shipping: ${order.currencyCode} ${Number(order.shippingCharge).toFixed(2)}`, { x: 365, y, size: 10, font });
    y -= 18;
    page.drawText(`Order Total: ${order.currencyCode} ${Number(order.totalAmount).toFixed(2)}`, { x: 365, y, size: 11, font: bold });
  }

  const bytes = await pdf.save();
  return { filename: `${order.orderNumber}-${params.docType.toLowerCase()}.pdf`, bytes };
}
