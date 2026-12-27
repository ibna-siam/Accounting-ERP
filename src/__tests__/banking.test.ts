import { describe, expect, it, vi } from "vitest";
import { GET as bankAccountDetailGet, POST as bankAccountActionPost } from "@/app/api/banking/accounts/[id]/route";
import { GET as bankAccountsGet, POST as bankAccountsPost } from "@/app/api/banking/accounts/route";
import { GET as importsGet, POST as importsPost } from "@/app/api/banking/imports/route";
import { POST as reconCompletePost } from "@/app/api/banking/reconciliations/[id]/complete/route";
import { GET as reconDetailGet } from "@/app/api/banking/reconciliations/[id]/route";
import { GET as reconsGet, POST as reconsPost } from "@/app/api/banking/reconciliations/route";
import { GET as txMatchGet, POST as txMatchPost } from "@/app/api/banking/transactions/[id]/match/route";
import { GET as txGet } from "@/app/api/banking/transactions/route";
import { GET as transfersGet, POST as transfersPost } from "@/app/api/banking/transfers/route";
import { GET as cashMgmtGet } from "@/app/api/cash-management/route";
import { validateJournalLines } from "@/server/accounting/posting-service";
import { maskAccountNumber, parseBankStatementCsv } from "@/server/banking/csv-parser";
import {
  buildBankAdjustmentJournalLines,
  buildBankTransferJournalLines,
  calculateReconciliationSummary,
  scoreMatchCandidates,
} from "@/server/banking/matching-engine";
import { ALL_PERMISSION_KEYS } from "@/server/rbac/permissions";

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
const BANK_ACC_1 = "44444444-4444-4444-8444-444444444444";
const BANK_ACC_2 = "55555555-5555-4555-8555-555555555555";
const EXPENSE_ACC = "66666666-6666-4666-8666-666666666666";
const INCOME_ACC = "77777777-7777-4777-8777-777777777777";

describe("Phase 9: Banking, Cash Management & Bank Reconciliation", () => {
  describe("Sensitive Data Masking", () => {
    it("masks full bank account numbers and retains only last 4 digits", () => {
      expect(maskAccountNumber("4532-8891-0023-9941")).toEqual({
        masked: "********9941",
        last4: "9941",
      });
      expect(maskAccountNumber("1234")).toEqual({ masked: "****1234", last4: "1234" });
      expect(maskAccountNumber("   ")).toEqual({ masked: null, last4: null });
    });
  });

  describe("CSV Bank Statement Parser", () => {
    it("parses quoted commas, signed amounts, accounting parentheses, and collects invalid rows cleanly", () => {
      const csv = [
        "Date,Description,Amount,Reference,ExtID",
        '2026-12-01,"Helvetia Partners, LLC Wire",1500.50,INV-0001,EXT-1',
        '12/02/2026,"Monthly Bank Fee",(25.00),FEE-12,EXT-2',
        "bad-date,Broken Row,100.00,,EXT-3",
      ].join("\n");

      const parsed = parseBankStatementCsv({
        csvText: csv,
        bankAccountId: BANK_ACC_1,
        mapping: {
          dateColumn: "Date",
          descriptionColumn: "Description",
          amountColumn: "Amount",
          referenceColumn: "Reference",
          externalIdColumn: "ExtID",
          dateFormat: "AUTO",
        },
      });

      expect(parsed.rows).toHaveLength(2);
      expect(parsed.errors).toHaveLength(1);
      expect(parsed.rows[0].description).toBe("Helvetia Partners, LLC Wire");
      expect(parsed.rows[0].signedAmount).toBe("1500.5000");
      expect(parsed.rows[0].creditAmount).toBe("1500.5000");
      expect(parsed.rows[1].transactionDate).toBe("2026-12-02");
      expect(parsed.rows[1].signedAmount).toBe("-25.0000");
      expect(parsed.rows[1].debitAmount).toBe("25.0000");
      expect(parsed.errors[0].row).toBe(4);
    });

    it("supports separate Debit and Credit columns and rejects dual-populated rows", () => {
      const csv = [
        "Date,Desc,Debit,Credit",
        "15/12/2026,Supplier Wire,420.00,",
        "16/12/2026,Interest Earned,,12.75",
        "17/12/2026,Invalid Both,10.00,20.00",
      ].join("\n");

      const parsed = parseBankStatementCsv({
        csvText: csv,
        bankAccountId: BANK_ACC_1,
        mapping: {
          dateColumn: "Date",
          descriptionColumn: "Desc",
          debitColumn: "Debit",
          creditColumn: "Credit",
          dateFormat: "DD/MM/YYYY",
        },
      });

      expect(parsed.rows).toHaveLength(2);
      expect(parsed.errors).toHaveLength(1);
      expect(parsed.rows[0].transactionDate).toBe("2026-12-15");
      expect(parsed.rows[0].signedAmount).toBe("-420.0000");
      expect(parsed.rows[1].signedAmount).toBe("12.7500");
    });
  });

  describe("Deterministic Rule-Based Matching Engine", () => {
    it("ranks exact amount + date + reference candidates deterministically and excludes currency/date mismatches", () => {
      const candidates = [
        {
          journalLineId: "line-1",
          journalEntryId: "je-1",
          journalNumber: "JE-001",
          transactionDate: "2026-12-01",
          reference: "INV-2048",
          description: "Helvetia Partners receipt",
          signedAmount: "1500.0000",
          currencyCode: "USD",
        },
        {
          journalLineId: "line-2",
          journalEntryId: "je-2",
          journalNumber: "JE-002",
          transactionDate: "2026-12-04",
          reference: "OTHER",
          description: "Generic deposit",
          signedAmount: "1500.0000",
          currencyCode: "USD",
        },
        {
          journalLineId: "line-3",
          journalEntryId: "je-3",
          journalNumber: "JE-003",
          transactionDate: "2026-12-01",
          reference: "INV-2048",
          description: "Wrong currency",
          signedAmount: "1500.0000",
          currencyCode: "EUR",
        },
        {
          journalLineId: "line-4",
          journalEntryId: "je-4",
          journalNumber: "JE-004",
          transactionDate: "2026-12-20",
          reference: "INV-2048",
          description: "Outside date tolerance",
          signedAmount: "1500.0000",
          currencyCode: "USD",
        },
      ];

      const scored = scoreMatchCandidates({
        statementDate: "2026-12-01",
        statementSignedAmount: "1500.0000",
        statementCurrency: "USD",
        statementReference: "INV-2048",
        statementDescription: "Wire from Helvetia Partners",
        dateToleranceDays: 5,
        candidates,
      });

      expect(scored).toHaveLength(2);
      expect(scored[0].journalLineId).toBe("line-1");
      expect(scored[0].score).toBeGreaterThan(scored[1].score);
      expect(scored[0].reasons).toContain("Reference match");
    });
  });

  describe("Balanced Bank Transfer & Categorization GL Builders", () => {
    it("produces balanced GL entries for transfers, bank charges, and interest received", () => {
      const trf = buildBankTransferJournalLines({
        sourceLedgerAccountId: BANK_ACC_1,
        destinationLedgerAccountId: BANK_ACC_2,
        amount: "2500.00",
        reference: "TRF-01",
        description: "Treasury sweep",
      });
      const vTrf = validateJournalLines(trf);
      expect(vTrf.totalDebitFixed).toBe("2500.0000");
      expect(vTrf.totalCreditFixed).toBe("2500.0000");
      expect(trf[0].accountId).toBe(BANK_ACC_2); // Dr Destination
      expect(trf[1].accountId).toBe(BANK_ACC_1); // Cr Source

      expect(() =>
        buildBankTransferJournalLines({
          sourceLedgerAccountId: BANK_ACC_1,
          destinationLedgerAccountId: BANK_ACC_1,
          amount: "100",
          reference: "BAD",
          description: "Same account",
        })
      ).toThrow();

      const fee = buildBankAdjustmentJournalLines({
        bankLedgerAccountId: BANK_ACC_1,
        counterpartAccountId: EXPENSE_ACC,
        signedAmount: "-35.0000",
        description: "Monthly wire fee",
      });
      const vFee = validateJournalLines(fee);
      expect(vFee.totalDebitFixed).toBe("35.0000");
      expect(fee[0].accountId).toBe(EXPENSE_ACC); // Dr Bank Charges
      expect(fee[1].accountId).toBe(BANK_ACC_1); // Cr Bank

      const interest = buildBankAdjustmentJournalLines({
        bankLedgerAccountId: BANK_ACC_1,
        counterpartAccountId: INCOME_ACC,
        signedAmount: "18.2500",
        description: "Savings interest",
      });
      const vInt = validateJournalLines(interest);
      expect(vInt.totalDebitFixed).toBe("18.2500");
      expect(interest[0].accountId).toBe(BANK_ACC_1); // Dr Bank
      expect(interest[1].accountId).toBe(INCOME_ACC); // Cr Interest Income
    });
  });

  describe("Reconciliation Formula", () => {
    it("calculates exact balanced and unbalanced reconciliation differences", () => {
      const balanced = calculateReconciliationSummary({
        statementClosingBalance: "10500.0000",
        bookClosingBalance: "10200.0000",
        depositsInTransit: "500.0000",
        outstandingPayments: "800.0000",
      });
      expect(balanced.adjustedBankBalance).toBe("10200.0000");
      expect(balanced.reconciliationDifference).toBe("0.0000");
      expect(balanced.isBalanced).toBe(true);

      const unbalanced = calculateReconciliationSummary({
        statementClosingBalance: "10500.0000",
        bookClosingBalance: "10150.0000",
        depositsInTransit: "500.0000",
        outstandingPayments: "800.0000",
      });
      expect(unbalanced.reconciliationDifference).toBe("50.0000");
      expect(unbalanced.isBalanced).toBe(false);
    });
  });

  describe("RBAC Catalog & API Auth / Validation Guards", () => {
    it("registers all Phase 9 banking permissions in ALL_PERMISSION_KEYS", () => {
      const required = [
        "bank_accounts.view",
        "bank_accounts.create",
        "bank_accounts.archive",
        "bank_transactions.view",
        "bank_transactions.import",
        "bank_transactions.match",
        "bank_transactions.unmatch",
        "bank_transactions.exclude",
        "bank_transactions.post",
        "bank_reconciliation.view",
        "bank_reconciliation.create",
        "bank_reconciliation.complete",
        "bank_reconciliation.reopen",
        "cash_management.view",
      ];
      for (const perm of required) {
        expect(ALL_PERMISSION_KEYS).toContain(perm);
      }
    });

    it("rejects unauthenticated requests with 401 and invalid POST payloads with 400 across all 10 Phase 9 routes", async () => {
      const qs = `organizationId=${ORG_ID}&companyId=${COMP_ID}`;
      const ctx = { params: Promise.resolve({ id: ENTITY_ID }) };

      expect((await bankAccountsGet(new Request(`http://localhost/api/banking/accounts?${qs}`))).status).toBe(401);
      expect((await bankAccountDetailGet(new Request(`http://localhost/api/banking/accounts/${ENTITY_ID}?${qs}`), ctx)).status).toBe(401);
      expect((await transfersGet(new Request(`http://localhost/api/banking/transfers?${qs}`))).status).toBe(401);
      expect((await importsGet(new Request(`http://localhost/api/banking/imports?${qs}`))).status).toBe(401);
      expect((await txGet(new Request(`http://localhost/api/banking/transactions?${qs}`))).status).toBe(401);
      expect((await txMatchGet(new Request(`http://localhost/api/banking/transactions/${ENTITY_ID}/match?${qs}`), ctx)).status).toBe(401);
      expect((await reconsGet(new Request(`http://localhost/api/banking/reconciliations?${qs}`))).status).toBe(401);
      expect((await reconDetailGet(new Request(`http://localhost/api/banking/reconciliations/${ENTITY_ID}?${qs}`), ctx)).status).toBe(401);
      expect((await cashMgmtGet(new Request(`http://localhost/api/cash-management?${qs}`))).status).toBe(401);

      expect((await bankAccountsPost(new Request("http://localhost/api/banking/accounts", { method: "POST", body: "{}" }))).status).toBe(400);
      expect((await bankAccountActionPost(new Request(`http://localhost/api/banking/accounts/${ENTITY_ID}`, { method: "POST", body: "{}" }), ctx)).status).toBe(400);
      expect((await transfersPost(new Request("http://localhost/api/banking/transfers", { method: "POST", body: "{}" }))).status).toBe(400);
      expect((await importsPost(new Request("http://localhost/api/banking/imports", { method: "POST", body: "{}" }))).status).toBe(400);
      expect((await txMatchPost(new Request(`http://localhost/api/banking/transactions/${ENTITY_ID}/match`, { method: "POST", body: "{}" }), ctx)).status).toBe(400);
      expect((await reconsPost(new Request("http://localhost/api/banking/reconciliations", { method: "POST", body: "{}" }))).status).toBe(400);
      expect((await reconCompletePost(new Request(`http://localhost/api/banking/reconciliations/${ENTITY_ID}/complete`, { method: "POST", body: "{}" }), ctx)).status).toBe(400);
    });
  });
});
