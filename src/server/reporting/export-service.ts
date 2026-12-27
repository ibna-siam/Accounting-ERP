import "server-only";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

export function escapeCsvValue(val: string | number | null | undefined): string {
  const str = val === null || val === undefined ? "" : String(val);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvString(headers: string[], rows: Array<Array<string | number | null | undefined>>): string {
  const lines = [headers.map(escapeCsvValue).join(",")];
  for (const row of rows) {
    lines.push(row.map(escapeCsvValue).join(","));
  }
  return lines.join("\r\n");
}

export interface PdfReportSection {
  heading: string;
  rows: Array<{ label: string; value: string; bold?: boolean }>;
}

export async function renderFinancialReportPdfBytes(params: {
  companyName: string;
  reportTitle: string;
  periodLabel: string;
  currencyCode: string;
  generatedAt: string;
  sections: PdfReportSection[];
}): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  let page = pdf.addPage([595.28, 841.89]); // A4
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  let y = 795;
  page.drawText(params.companyName, { x: 48, y, size: 15, font: bold, color: rgb(0.08, 0.11, 0.18) });
  y -= 20;
  page.drawText(params.reportTitle, { x: 48, y, size: 13, font: bold, color: rgb(0.31, 0.43, 0.96) });
  y -= 16;
  page.drawText(`${params.periodLabel}  •  Currency: ${params.currencyCode}  •  Basis: Posted General Ledger`, {
    x: 48,
    y,
    size: 8.5,
    font,
    color: rgb(0.38, 0.42, 0.5),
  });
  y -= 26;

  for (const section of params.sections) {
    if (y < 90) {
      page = pdf.addPage([595.28, 841.89]);
      y = 795;
    }
    page.drawText(section.heading.toUpperCase(), {
      x: 48,
      y,
      size: 9.5,
      font: bold,
      color: rgb(0.2, 0.24, 0.34),
    });
    y -= 15;

    for (const row of section.rows) {
      if (y < 60) {
        page = pdf.addPage([595.28, 841.89]);
        y = 795;
      }
      const f = row.bold ? bold : font;
      page.drawText(row.label.slice(0, 68), { x: 54, y, size: 9, font: f });
      page.drawText(row.value, { x: 455, y, size: 9, font: f });
      y -= 14;
    }
    y -= 10;
  }

  page.drawText(`Generated: ${params.generatedAt}`, {
    x: 48,
    y: 30,
    size: 8,
    font,
    color: rgb(0.45, 0.48, 0.55),
  });

  return pdf.save();
}
