import { describe, expect, it, vi } from "vitest";
import { GET as apGet } from "@/app/api/accounts-payable/route";
import { GET as billPdfGet } from "@/app/api/purchases/bills/[id]/pdf/route";
import { GET as billDetailGet, POST as billActionPost } from "@/app/api/purchases/bills/[id]/route";
import { GET as billsGet, POST as billsPost } from "@/app/api/purchases/bills/route";
import { GET as scnGet, POST as scnPost } from "@/app/api/purchases/credit-notes/route";
import { POST as payAllocPost } from "@/app/api/purchases/payments/[id]/allocations/route";
import { GET as payDetailGet } from "@/app/api/purchases/payments/[id]/route";
import { GET as paymentsGet, POST as paymentsPost } from "@/app/api/purchases/payments/route";
import { GET as purchaseSettingsGet, POST as purchaseSettingsPost } from "@/app/api/purchases/settings/route";
import { POST as rcptAllocPost } from "@/app/api/sales/receipts/[id]/allocations/route";
import { GET as rcptDetailGet } from "@/app/api/sales/receipts/[id]/route";
import { GET as receiptsGet, POST as receiptsPost } from "@/app/api/sales/receipts/route";
import { validateJournalLines } from "@/server/accounting/posting-service";
import { renderBillPdfBytes } from "@/server/purchases/pdf-service";
import { ALL_PERMISSION_KEYS } from "@/server/rbac/permissions";
import {
  assertValidBillTransition,
  buildBillJournalLines,
  buildCustomerReceiptJournalLines,
  buildSupplierCreditNoteJournalLines,
  buildSupplierPaymentJournalLines,
  calculateDocumentTotals,
  derivePaymentStatusFromBalances,
} from "@/server/sales/calculations";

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
const ENTITY_ID = "33333333-3333-4333-8333-333333333333";
const EXPENSE_ACC_ID = "44444444-4444-4444-8444-444444444444";
const AP_ACC_ID = "55555555-5555-4555-8555-555555555555";
const AR_ACC_ID = "66666666-6666-4666-8666-666666666666";
const TAX_ACC_ID = "77777777-7777-4777-8777-777777777777";
const BANK_ACC_ID = "88888888-8888-4888-8888-888888888888";

describe("Phase 8: Purchases, Accounts Payable (AP) & Shared Payment Allocations", () => {
  describe("Purchase Calculation & Status Derivation", () => {
    it("reuses exact decimal calculation engine for supplier bills with discounts and inclusive tax", () => {
      const calc = calculateDocumentTotals({
        taxTreatment: "INCLUSIVE",
        discountType: "FIXED",
        discountValue: "15.00",
        lines: [
          {
            description: "Cloud Hosting Servers",
            quantity: "2",
            unitPrice: "65.00",
            taxRatePercent: "15",
            taxAccountId: TAX_ACC_ID,
            incomeAccountId: EXPENSE_ACC_ID,
          },
        ],
      });
      // Gross 130 - 15 = 115 inclusive @ 15% => net 100.0000, tax 15.0000, total 115.0000
      expect(calc.subtotal).toBe("100.0000");
      expect(calc.taxTotal).toBe("15.0000");
      expect(calc.total).toBe("115.0000");
    });

    it("enforces supplier bill lifecycle and derives payment status strictly from balances", () => {
      expect(() => assertValidBillTransition("DRAFT", "ISSUED")).not.toThrow();
      expect(() => assertValidBillTransition("ISSUED", "VOID")).not.toThrow();
      expect(() => assertValidBillTransition("ISSUED", "PAID")).toThrow();
      expect(() => assertValidBillTransition("VOID", "ISSUED")).toThrow();

      expect(derivePaymentStatusFromBalances({ total: "1000.0000", amountPaid: "0.0000", creditApplied: "0.0000" })).toBe("ISSUED");
      expect(derivePaymentStatusFromBalances({ total: "1000.0000", amountPaid: "400.0000", creditApplied: "0.0000" })).toBe("PARTIALLY_PAID");
      expect(derivePaymentStatusFromBalances({ total: "1000.0000", amountPaid: "800.0000", creditApplied: "200.0000" })).toBe("PAID");
    });
  });

  describe("Balanced GL Journal Line Builders (AP, Supplier Credits, Receipts & Payments)", () => {
    it("builds balanced double-entry journals for Supplier Bills and Supplier Credit Notes", () => {
      const billLines = buildBillJournalLines({
        apAccountId: AP_ACC_ID,
        defaultInputTaxAccountId: TAX_ACC_ID,
        billNumber: "BILL-0001",
        lines: [
          {
            description: "Office Equipment",
            expenseAccountId: EXPENSE_ACC_ID,
            taxAccountId: TAX_ACC_ID,
            lineSubtotal: "500.0000",
            lineTax: "75.0000",
            lineTotal: "575.0000",
          },
        ],
      });
      const validatedBill = validateJournalLines(billLines);
      expect(validatedBill.totalDebitFixed).toBe("575.0000");
      expect(validatedBill.totalCreditFixed).toBe("575.0000");

      const scnLines = buildSupplierCreditNoteJournalLines({
        apAccountId: AP_ACC_ID,
        defaultInputTaxAccountId: TAX_ACC_ID,
        creditNoteNumber: "SCN-0001",
        lines: [
          {
            description: "Returned Item",
            expenseAccountId: EXPENSE_ACC_ID,
            taxAccountId: TAX_ACC_ID,
            lineSubtotal: "100.0000",
            lineTax: "15.0000",
            lineTotal: "115.0000",
          },
        ],
      });
      const validatedScn = validateJournalLines(scnLines);
      expect(validatedScn.totalDebitFixed).toBe("115.0000");
      expect(validatedScn.totalCreditFixed).toBe("115.0000");
    });

    it("builds balanced double-entry journals for Customer Receipts (Dr Cash / Cr AR) and Supplier Payments (Dr AP / Cr Cash)", () => {
      const rcptLines = buildCustomerReceiptJournalLines({
        cashBankAccountId: BANK_ACC_ID,
        arAccountId: AR_ACC_ID,
        paymentNumber: "RCPT-0001",
        amount: "1250.50",
      });
      const validatedRcpt = validateJournalLines(rcptLines);
      expect(validatedRcpt.totalDebitFixed).toBe("1250.5000");
      expect(validatedRcpt.totalCreditFixed).toBe("1250.5000");
      expect(rcptLines[0].accountId).toBe(BANK_ACC_ID);
      expect(rcptLines[0].debitAmount).toBe("1250.5000");
      expect(rcptLines[1].accountId).toBe(AR_ACC_ID);
      expect(rcptLines[1].creditAmount).toBe("1250.5000");

      const payLines = buildSupplierPaymentJournalLines({
        cashBankAccountId: BANK_ACC_ID,
        apAccountId: AP_ACC_ID,
        paymentNumber: "PAY-0001",
        amount: "575.00",
      });
      const validatedPay = validateJournalLines(payLines);
      expect(validatedPay.totalDebitFixed).toBe("575.0000");
      expect(validatedPay.totalCreditFixed).toBe("575.0000");
      expect(payLines[0].accountId).toBe(AP_ACC_ID);
      expect(payLines[0].debitAmount).toBe("575.0000");
      expect(payLines[1].accountId).toBe(BANK_ACC_ID);
      expect(payLines[1].creditAmount).toBe("575.0000");
    });
  });

  describe("Supplier Bill PDF Rendering", () => {
    it("generates valid %PDF- binary output", async () => {
      const bytes = await renderBillPdfBytes({
        companyName: "Meridian Advisory LLC",
        billNumber: "BILL-0001",
        supplierInvoiceNumber: "SUP-991",
        issueDate: "2026-12-01",
        dueDate: "2026-12-31",
        currencyCode: "USD",
        supplierName: "Neon Cloud Services",
        subtotal: "500.0000",
        discountTotal: "0.0000",
        taxTotal: "75.0000",
        total: "575.0000",
        outstandingBalance: "575.0000",
        lines: [{ description: "Database Hosting", quantity: "1", unitPrice: "500", lineTotal: "500" }],
      });
      expect(bytes.byteLength).toBeGreaterThan(500);
      expect(Buffer.from(bytes.slice(0, 5)).toString("ascii")).toBe("%PDF-");
    });
  });

  describe("RBAC Catalog & API Auth / Validation Guards", () => {
    it("registers all Phase 8 permissions in ALL_PERMISSION_KEYS", () => {
      const required = [
        "purchases.view",
        "purchases.create",
        "purchases.update",
        "purchases.approve",
        "purchases.issue",
        "purchases.void",
        "purchases.export",
        "purchases.settings.view",
        "purchases.settings.manage",
        "supplier_credit_notes.view",
        "supplier_credit_notes.create",
        "supplier_credit_notes.issue",
        "accounts_payable.view",
        "accounts_payable.reconcile",
        "payments.view",
        "payments.create",
        "payments.allocate",
        "payments.reverse",
        "payments.export",
      ];
      for (const perm of required) {
        expect(ALL_PERMISSION_KEYS).toContain(perm);
      }
    });

    it("rejects unauthenticated requests with 401 and invalid POST payloads with 400 across all 12 Phase 8 routes", async () => {
      const qs = `organizationId=${ORG_ID}&companyId=${COMP_ID}`;
      const ctx = { params: Promise.resolve({ id: ENTITY_ID }) };

      expect((await purchaseSettingsGet(new Request(`http://localhost/api/purchases/settings?${qs}`))).status).toBe(401);
      expect((await billsGet(new Request(`http://localhost/api/purchases/bills?${qs}`))).status).toBe(401);
      expect((await billDetailGet(new Request(`http://localhost/api/purchases/bills/${ENTITY_ID}?${qs}`), ctx)).status).toBe(401);
      expect((await billPdfGet(new Request(`http://localhost/api/purchases/bills/${ENTITY_ID}/pdf?${qs}`), ctx)).status).toBe(401);
      expect((await scnGet(new Request(`http://localhost/api/purchases/credit-notes?${qs}`))).status).toBe(401);
      expect((await apGet(new Request(`http://localhost/api/accounts-payable?${qs}`))).status).toBe(401);
      expect((await paymentsGet(new Request(`http://localhost/api/purchases/payments?${qs}`))).status).toBe(401);
      expect((await payDetailGet(new Request(`http://localhost/api/purchases/payments/${ENTITY_ID}?${qs}`), ctx)).status).toBe(401);
      expect((await receiptsGet(new Request(`http://localhost/api/sales/receipts?${qs}`))).status).toBe(401);
      expect((await rcptDetailGet(new Request(`http://localhost/api/sales/receipts/${ENTITY_ID}?${qs}`), ctx)).status).toBe(401);

      expect((await purchaseSettingsPost(new Request("http://localhost/api/purchases/settings", { method: "POST", body: "{}" }))).status).toBe(400);
      expect((await billsPost(new Request("http://localhost/api/purchases/bills", { method: "POST", body: "{}" }))).status).toBe(400);
      expect((await billActionPost(new Request(`http://localhost/api/purchases/bills/${ENTITY_ID}`, { method: "POST", body: "{}" }), ctx)).status).toBe(400);
      expect((await scnPost(new Request("http://localhost/api/purchases/credit-notes", { method: "POST", body: "{}" }))).status).toBe(400);
      expect((await paymentsPost(new Request("http://localhost/api/purchases/payments", { method: "POST", body: "{}" }))).status).toBe(400);
      expect((await payAllocPost(new Request(`http://localhost/api/purchases/payments/${ENTITY_ID}/allocations`, { method: "POST", body: "{}" }), ctx)).status).toBe(400);
      expect((await receiptsPost(new Request("http://localhost/api/sales/receipts", { method: "POST", body: "{}" }))).status).toBe(400);
      expect((await rcptAllocPost(new Request(`http://localhost/api/sales/receipts/${ENTITY_ID}/allocations`, { method: "POST", body: "{}" }), ctx)).status).toBe(400);
    });
  });
});
