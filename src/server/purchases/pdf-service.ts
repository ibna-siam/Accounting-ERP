import "server-only";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { getDb } from "@/lib/db";
import { purchaseDocuments } from "@/lib/db/schema";
import { getConfiguredCapabilities, requireStorageEnv } from "@/lib/env/server";
import { buildTenantObjectKey, createPresignedDownloadUrl, getStorageClient } from "@/lib/storage";
import { getSupplierBillDetail } from "./bills-service";

export async function renderBillPdfBytes(params: {
  companyName: string;
  billNumber: string;
  supplierInvoiceNumber?: string | null;
  issueDate: string;
  dueDate: string;
  currencyCode: string;
  supplierName: string;
  subtotal: string;
  discountTotal: string;
  taxTotal: string;
  total: string;
  outstandingBalance: string;
  notes?: string | null;
  lines: Array<{
    description: string;
    quantity: string;
    unitPrice: string;
    lineTotal: string;
  }>;
}): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595.28, 841.89]); // A4
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  let y = 790;
  page.drawText(params.companyName, { x: 50, y, size: 16, font: bold, color: rgb(0.08, 0.11, 0.18) });
  page.drawText("SUPPLIER BILL", { x: 405, y, size: 16, font: bold, color: rgb(0.31, 0.43, 0.96) });
  y -= 26;

  page.drawText(`Bill #: ${params.billNumber}`, { x: 50, y, size: 10, font: bold });
  page.drawText(`Issue Date: ${params.issueDate}`, { x: 380, y, size: 10, font });
  y -= 16;
  page.drawText(`Supplier: ${params.supplierName}`, { x: 50, y, size: 10, font });
  page.drawText(`Due Date: ${params.dueDate}`, { x: 380, y, size: 10, font });
  if (params.supplierInvoiceNumber) {
    y -= 16;
    page.drawText(`Supplier Ref: ${params.supplierInvoiceNumber}`, { x: 50, y, size: 9, font });
  }
  y -= 28;

  page.drawText("Description", { x: 50, y, size: 9, font: bold });
  page.drawText("Qty", { x: 330, y, size: 9, font: bold });
  page.drawText("Unit Price", { x: 395, y, size: 9, font: bold });
  page.drawText("Total", { x: 485, y, size: 9, font: bold });
  y -= 14;

  for (const line of params.lines) {
    if (y < 120) break;
    page.drawText(line.description.slice(0, 50), { x: 50, y, size: 9, font });
    page.drawText(Number(line.quantity).toFixed(2), { x: 330, y, size: 9, font });
    page.drawText(Number(line.unitPrice).toFixed(2), { x: 395, y, size: 9, font });
    page.drawText(`${params.currencyCode} ${Number(line.lineTotal).toFixed(2)}`, { x: 475, y, size: 9, font });
    y -= 16;
  }

  y -= 18;
  page.drawText(`Subtotal: ${params.currencyCode} ${Number(params.subtotal).toFixed(2)}`, { x: 365, y, size: 10, font });
  y -= 15;
  page.drawText(`Discount: ${params.currencyCode} ${Number(params.discountTotal).toFixed(2)}`, { x: 365, y, size: 10, font });
  y -= 15;
  page.drawText(`Tax: ${params.currencyCode} ${Number(params.taxTotal).toFixed(2)}`, { x: 365, y, size: 10, font });
  y -= 18;
  page.drawText(`Bill Total: ${params.currencyCode} ${Number(params.total).toFixed(2)}`, { x: 365, y, size: 11, font: bold });
  y -= 16;
  page.drawText(`Balance Due: ${params.currencyCode} ${Number(params.outstandingBalance).toFixed(2)}`, { x: 365, y, size: 11, font: bold });

  if (params.notes) {
    y -= 28;
    page.drawText(`Notes: ${params.notes.slice(0, 120)}`, { x: 50, y, size: 9, font });
  }

  return pdf.save();
}

export async function generateAndStoreBillPdf(params: {
  organizationId: string;
  companyId: string;
  companyName: string;
  billId: string;
  actorUserId: string;
}) {
  const detail = await getSupplierBillDetail({ companyId: params.companyId, billId: params.billId });
  const billNum = detail.billNumber ?? `DRAFT-${detail.id.slice(0, 8)}`;

  const bytes = await renderBillPdfBytes({
    companyName: params.companyName,
    billNumber: billNum,
    supplierInvoiceNumber: detail.supplierInvoiceNumber,
    issueDate: detail.issueDate,
    dueDate: detail.dueDate,
    currencyCode: detail.currencyCode,
    supplierName: String(detail.supplierSnapshot?.displayName ?? "Supplier"),
    subtotal: detail.subtotal,
    discountTotal: detail.discountTotal,
    taxTotal: detail.taxTotal,
    total: detail.total,
    outstandingBalance: detail.outstandingBalance,
    notes: detail.notes,
    lines: detail.lines,
  });

  const caps = getConfiguredCapabilities();
  if (!caps.storage) {
    return { bytes, fileName: `${billNum}.pdf`, stored: false as const, downloadUrl: null };
  }

  const { bucket } = requireStorageEnv();
  const objectKey = buildTenantObjectKey({
    organizationId: params.organizationId,
    companyId: params.companyId,
    entityType: "supplier_bill_pdf",
    documentId: detail.id,
    fileName: `${billNum}.pdf`,
  });

  const client = getStorageClient();
  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: objectKey,
      Body: bytes,
      ContentType: "application/pdf",
    })
  );

  await getDb()
    .insert(purchaseDocuments)
    .values({
      organizationId: params.organizationId,
      companyId: params.companyId,
      entityType: "SUPPLIER_BILL",
      entityId: detail.id,
      bucketName: bucket,
      objectKey,
      fileName: `${billNum}.pdf`,
      mimeType: "application/pdf",
      sizeBytes: bytes.byteLength,
      createdByUserId: params.actorUserId,
    })
    .onConflictDoNothing();

  const presigned = await createPresignedDownloadUrl({
    organizationId: params.organizationId,
    companyId: params.companyId,
    objectKey,
  });

  return { bytes, fileName: `${billNum}.pdf`, stored: true as const, downloadUrl: presigned.url };
}
