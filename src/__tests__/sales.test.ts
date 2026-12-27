import { describe, expect, it, vi } from "vitest";
import { GET as arGet } from "@/app/api/sales/ar/route";
import { GET as creditNotesGet, POST as creditNotesPost } from "@/app/api/sales/credit-notes/route";
import { GET as estimateDetailGet, POST as estimateActionPost } from "@/app/api/sales/estimates/[id]/route";
import { GET as estimatesGet, POST as estimatesPost } from "@/app/api/sales/estimates/route";
import { GET as invoicePdfGet } from "@/app/api/sales/invoices/[id]/pdf/route";
import { GET as invoiceDetailGet, POST as invoiceActionPost } from "@/app/api/sales/invoices/[id]/route";
import { GET as invoicesGet, POST as invoicesPost } from "@/app/api/sales/invoices/route";
import { GET as salesSettingsGet, POST as salesSettingsPost } from "@/app/api/sales/settings/route";
import { validateJournalLines } from "@/server/accounting/posting-service";
import { ALL_PERMISSION_KEYS } from "@/server/rbac/permissions";
import {
  assertValidEstimateTransition,
  assertValidInvoiceTransition,
  buildCreditNoteJournalLines,
  buildInvoiceJournalLines,
  calculateDocumentTotals,
  calculateDueDate,
  classifyAgingBucket,
} from "@/server/sales/calculations";
import { renderInvoicePdfBytes } from "@/server/sales/pdf-service";

vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
}));

vi.mock("@/lib/auth", () => ({
  getAuth: () => ({
    api: {
      getSession: async () => null,
    },
  }),
}));

const ORG_ID = "11111111-1111-4111-8111-111111111111";
const COMP_ID = "22222222-2222-4222-8222-222222222222";
const CUST_ID = "33333333-3333-4333-8333-333333333333";
const INCOME_ACC_ID = "44444444-4444-4444-8444-444444444444";
const AR_ACC_ID = "55555555-5555-4555-8555-555555555555";
const TAX_ACC_ID = "66666666-6666-4666-8666-666666666666";

describe("Phase 7: Sales, Invoicing & Accounts Receivable (AR)", () => {
  describe("Exact Decimal Calculation Engine", () => {
    it("calculates tax-exclusive line totals with line and invoice percentage discounts", () => {
      const result = calculateDocumentTotals({
        taxTreatment: "EXCLUSIVE",
        discountType: "PERCENT",
        discountValue: "10",
        lines: [
          {
            description: "Advisory Retainer",
            quantity: "2",
            unitPrice: "500.00",
            discountType: "FIXED",
            discountValue: "50.00",
            taxRatePercent: "15",
            taxAccountId: TAX_ACC_ID,
            incomeAccountId: INCOME_ACC_ID,
          },
        ],
      });

      // Gross 1000 - 50 line discount = 950; 10% invoice discount = 95 -> net 855; 15% tax = 128.25 -> total 983.25
      expect(result.subtotal).toBe("855.0000");
      expect(result.discountTotal).toBe("145.0000");
      expect(result.taxTotal).toBe("128.2500");
      expect(result.total).toBe("983.2500");
    });

    it("calculates tax-inclusive totals accurately without floating-point drift", () => {
      const result = calculateDocumentTotals({
        taxTreatment: "INCLUSIVE",
        lines: [
          {
            description: "Annual Software License",
            quantity: "1",
            unitPrice: "115.00",
            taxRatePercent: "15",
            taxAccountId: TAX_ACC_ID,
            incomeAccountId: INCOME_ACC_ID,
          },
        ],
      });

      expect(result.subtotal).toBe("100.0000");
      expect(result.taxTotal).toBe("15.0000");
      expect(result.total).toBe("115.0000");
    });

    it("calculates tax-exempt totals with zero tax even if rate is provided", () => {
      const result = calculateDocumentTotals({
        taxTreatment: "EXEMPT",
        lines: [
          {
            description: "Export Consulting",
            quantity: "3",
            unitPrice: "33.3333",
            taxRatePercent: "20",
            incomeAccountId: INCOME_ACC_ID,
          },
        ],
      });

      expect(result.subtotal).toBe("99.9999");
      expect(result.taxTotal).toBe("0.0000");
      expect(result.total).toBe("99.9999");
    });

    it("rejects empty lines, negative prices, zero quantity, and >100% discounts", () => {
      expect(() => calculateDocumentTotals({ taxTreatment: "EXCLUSIVE", lines: [] })).toThrow();
      expect(() =>
        calculateDocumentTotals({
          taxTreatment: "EXCLUSIVE",
          lines: [{ description: "Bad", quantity: "0", unitPrice: "10", incomeAccountId: INCOME_ACC_ID }],
        })
      ).toThrow();
      expect(() =>
        calculateDocumentTotals({
          taxTreatment: "EXCLUSIVE",
          lines: [{ description: "Bad", quantity: "1", unitPrice: "-5", incomeAccountId: INCOME_ACC_ID }],
        })
      ).toThrow();
      expect(() =>
        calculateDocumentTotals({
          taxTreatment: "EXCLUSIVE",
          discountType: "PERCENT",
          discountValue: "105",
          lines: [{ description: "Bad", quantity: "1", unitPrice: "10", incomeAccountId: INCOME_ACC_ID }],
        })
      ).toThrow();
    });
  });

  describe("Due Date & Aging Bucket Classification", () => {
    it("computes due dates and classifies boundary overdue days accurately", () => {
      expect(calculateDueDate("2026-01-01", 30)).toBe("2026-01-31");
      expect(classifyAgingBucket("2026-06-15", "2026-06-15")).toEqual({ bucket: "CURRENT", daysOverdue: 0 });
      expect(classifyAgingBucket("2026-06-15", "2026-06-16")).toEqual({ bucket: "DAYS_1_30", daysOverdue: 1 });
      expect(classifyAgingBucket("2026-06-01", "2026-07-01")).toEqual({ bucket: "DAYS_1_30", daysOverdue: 30 });
      expect(classifyAgingBucket("2026-06-01", "2026-07-02")).toEqual({ bucket: "DAYS_31_60", daysOverdue: 31 });
      expect(classifyAgingBucket("2026-06-01", "2026-07-31")).toEqual({ bucket: "DAYS_31_60", daysOverdue: 60 });
      expect(classifyAgingBucket("2026-06-01", "2026-08-01")).toEqual({ bucket: "DAYS_61_90", daysOverdue: 61 });
      expect(classifyAgingBucket("2026-06-01", "2026-08-30")).toEqual({ bucket: "DAYS_61_90", daysOverdue: 90 });
      expect(classifyAgingBucket("2026-06-01", "2026-08-31")).toEqual({ bucket: "DAYS_90_PLUS", daysOverdue: 91 });
    });
  });

  describe("Lifecycle State Machines", () => {
    it("enforces valid estimate and invoice transitions and blocks manual PAID transition", () => {
      expect(() => assertValidEstimateTransition("DRAFT", "SENT")).not.toThrow();
      expect(() => assertValidEstimateTransition("ACCEPTED", "CONVERTED")).not.toThrow();
      expect(() => assertValidEstimateTransition("DRAFT", "CONVERTED")).toThrow();
      expect(() => assertValidEstimateTransition("CONVERTED", "SENT")).toThrow();

      expect(() => assertValidInvoiceTransition("DRAFT", "ISSUED")).not.toThrow();
      expect(() => assertValidInvoiceTransition("ISSUED", "VOID")).not.toThrow();
      // Phase 7 rule: cannot mark PAID without payment allocation
      expect(() => assertValidInvoiceTransition("ISSUED", "PAID")).toThrow();
      expect(() => assertValidInvoiceTransition("VOID", "ISSUED")).toThrow();
    });
  });

  describe("Balanced Double-Entry Journal Line Generation", () => {
    it("produces balanced GL journal lines for taxable invoices and credit notes", () => {
      const invLines = buildInvoiceJournalLines({
        arAccountId: AR_ACC_ID,
        defaultTaxPayableAccountId: TAX_ACC_ID,
        invoiceNumber: "INV-0001",
        lines: [
          {
            description: "SaaS Subscription",
            incomeAccountId: INCOME_ACC_ID,
            taxAccountId: TAX_ACC_ID,
            lineSubtotal: "1000.0000",
            lineTax: "150.0000",
            lineTotal: "1150.0000",
          },
        ],
      });
      const validatedInv = validateJournalLines(invLines);
      expect(validatedInv.totalDebitFixed).toBe("1150.0000");
      expect(validatedInv.totalCreditFixed).toBe("1150.0000");

      const cnLines = buildCreditNoteJournalLines({
        arAccountId: AR_ACC_ID,
        defaultTaxPayableAccountId: TAX_ACC_ID,
        creditNoteNumber: "CN-0001",
        lines: [
          {
            description: "Partial Refund",
            incomeAccountId: INCOME_ACC_ID,
            taxAccountId: TAX_ACC_ID,
            lineSubtotal: "200.0000",
            lineTax: "30.0000",
            lineTotal: "230.0000",
          },
        ],
      });
      const validatedCn = validateJournalLines(cnLines);
      expect(validatedCn.totalDebitFixed).toBe("230.0000");
      expect(validatedCn.totalCreditFixed).toBe("230.0000");
    });
  });

  describe("PDF Document Rendering", () => {
    it("generates valid PDF binary output with %PDF- header", async () => {
      const bytes = await renderInvoicePdfBytes({
        companyName: "Meridian Advisory LLC",
        invoiceNumber: "INV-0001",
        issueDate: "2026-12-01",
        dueDate: "2026-12-31",
        currencyCode: "USD",
        customerName: "Helvetia Partners",
        subtotal: "1000.0000",
        discountTotal: "0.0000",
        taxTotal: "150.0000",
        total: "1150.0000",
        lines: [
          { description: "Consulting", quantity: "10", unitPrice: "100", lineTotal: "1000" },
        ],
      });

      expect(bytes.byteLength).toBeGreaterThan(500);
      const header = Buffer.from(bytes.slice(0, 5)).toString("ascii");
      expect(header).toBe("%PDF-");
    });
  });

  describe("RBAC Permission Catalog & API Auth Guards", () => {
    it("registers all Phase 7 sales permissions in ALL_PERMISSION_KEYS", () => {
      const required = [
        "estimates.view",
        "estimates.create",
        "estimates.convert",
        "invoices.view",
        "invoices.create",
        "invoices.issue",
        "invoices.void",
        "invoices.export",
        "credit_notes.view",
        "credit_notes.create",
        "credit_notes.issue",
        "accounts_receivable.view",
        "sales_settings.view",
        "sales_settings.manage",
      ];
      for (const perm of required) {
        expect(ALL_PERMISSION_KEYS).toContain(perm);
      }
    });

    it("rejects unauthenticated requests with 401 across all Sales API routes", async () => {
      const qs = `organizationId=${ORG_ID}&companyId=${COMP_ID}`;
      const ctx = { params: Promise.resolve({ id: CUST_ID }) };

      expect((await salesSettingsGet(new Request(`http://localhost/api/sales/settings?${qs}`))).status).toBe(401);
      expect((await estimatesGet(new Request(`http://localhost/api/sales/estimates?${qs}`))).status).toBe(401);
      expect((await estimateDetailGet(new Request(`http://localhost/api/sales/estimates/${CUST_ID}?${qs}`), ctx)).status).toBe(401);
      expect((await invoicesGet(new Request(`http://localhost/api/sales/invoices?${qs}`))).status).toBe(401);
      expect((await invoiceDetailGet(new Request(`http://localhost/api/sales/invoices/${CUST_ID}?${qs}`), ctx)).status).toBe(401);
      expect((await invoicePdfGet(new Request(`http://localhost/api/sales/invoices/${CUST_ID}/pdf?${qs}`), ctx)).status).toBe(401);
      expect((await creditNotesGet(new Request(`http://localhost/api/sales/credit-notes?${qs}`))).status).toBe(401);
      expect((await arGet(new Request(`http://localhost/api/sales/ar?${qs}`))).status).toBe(401);

      // Invalid POST payloads return 400 before hitting DB
      expect(
        (
          await salesSettingsPost(
            new Request("http://localhost/api/sales/settings", { method: "POST", body: "{}" })
          )
        ).status
      ).toBe(400);
      expect(
        (
          await estimatesPost(
            new Request("http://localhost/api/sales/estimates", { method: "POST", body: "{}" })
          )
        ).status
      ).toBe(400);
      expect(
        (
          await estimateActionPost(
            new Request(`http://localhost/api/sales/estimates/${CUST_ID}`, { method: "POST", body: "{}" }),
            ctx
          )
        ).status
      ).toBe(400);
      expect(
        (
          await invoicesPost(
            new Request("http://localhost/api/sales/invoices", { method: "POST", body: "{}" })
          )
        ).status
      ).toBe(400);
      expect(
        (
          await invoiceActionPost(
            new Request(`http://localhost/api/sales/invoices/${CUST_ID}`, { method: "POST", body: "{}" }),
            ctx
          )
        ).status
      ).toBe(400);
      expect(
        (
          await creditNotesPost(
            new Request("http://localhost/api/sales/credit-notes", { method: "POST", body: "{}" })
          )
        ).status
      ).toBe(400);
    });
  });
});
