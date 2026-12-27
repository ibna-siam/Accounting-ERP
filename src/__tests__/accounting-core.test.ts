import { describe, expect, it, vi } from "vitest";
import { GET as accountsGet, POST as accountsPost } from "@/app/api/accounting/accounts/route";
import { POST as journalPostRoute } from "@/app/api/accounting/journals/[id]/post/route";
import { POST as journalReverseRoute } from "@/app/api/accounting/journals/[id]/reverse/route";
import { GET as journalsGet, POST as journalsPost } from "@/app/api/accounting/journals/route";
import { GET as ledgerGet } from "@/app/api/accounting/ledger/route";
import { GET as periodsGet, POST as periodsPost } from "@/app/api/accounting/periods/route";
import { decimalsEqual, sumDecimals, toFixedMoney4 } from "@/lib/decimal";
import { PeriodLockedError, UnbalancedJournalError } from "@/lib/errors";
import { defaultNormalBalanceForCategory, detectCircularHierarchy } from "@/server/accounting/coa-service";
import { validatePostingDateAgainstLocks } from "@/server/accounting/periods-service";
import { validateJournalLines } from "@/server/accounting/posting-service";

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

describe("Phase 5: Accounting Core & Double-Entry Engine", () => {
  describe("Exact Decimal Arithmetic", () => {
    it("avoids IEEE-754 floating-point drift on 0.1 + 0.2", () => {
      const sum = sumDecimals(["0.1", "0.2"]);
      expect(toFixedMoney4(sum)).toBe("0.3000");
      expect(decimalsEqual(sum, "0.3")).toBe(true);
    });
  });

  describe("Chart of Accounts Rules", () => {
    it("maps default normal balances accurately", () => {
      expect(defaultNormalBalanceForCategory("ASSET")).toBe("DEBIT");
      expect(defaultNormalBalanceForCategory("EXPENSE")).toBe("DEBIT");
      expect(defaultNormalBalanceForCategory("LIABILITY")).toBe("CREDIT");
      expect(defaultNormalBalanceForCategory("EQUITY")).toBe("CREDIT");
      expect(defaultNormalBalanceForCategory("INCOME")).toBe("CREDIT");
    });

    it("detects self-parent and circular hierarchies", () => {
      const map = new Map<string, string | null>([
        ["a", "b"],
        ["b", "c"],
        ["c", null],
      ]);
      expect(detectCircularHierarchy("a", "a", map)).toBe(true);
      expect(detectCircularHierarchy("c", "a", map)).toBe(true);
      expect(detectCircularHierarchy("c", null, map)).toBe(false);
    });
  });

  describe("Double-Entry Journal Validation", () => {
    it("accepts balanced multi-line entries with exact precision", () => {
      const res = validateJournalLines([
        { accountId: "acc-1", debitAmount: "100.1234", creditAmount: "0" },
        { accountId: "acc-2", debitAmount: "0", creditAmount: "60.1234" },
        { accountId: "acc-3", debitAmount: "0", creditAmount: "40.0000" },
      ]);
      expect(res.totalDebitFixed).toBe("100.1234");
      expect(res.totalCreditFixed).toBe("100.1234");
    });

    it("rejects unbalanced entries even at 0.0001 difference", () => {
      expect(() =>
        validateJournalLines([
          { accountId: "acc-1", debitAmount: "100.0001", creditAmount: "0" },
          { accountId: "acc-2", debitAmount: "0", creditAmount: "100.0000" },
        ])
      ).toThrow(UnbalancedJournalError);
    });

    it("rejects < 2 lines, negative amounts, and dual-sided lines", () => {
      expect(() =>
        validateJournalLines([{ accountId: "acc-1", debitAmount: "10", creditAmount: "0" }])
      ).toThrow(/at least two lines/);

      expect(() =>
        validateJournalLines([
          { accountId: "acc-1", debitAmount: "-10", creditAmount: "0" },
          { accountId: "acc-2", debitAmount: "0", creditAmount: "-10" },
        ])
      ).toThrow(/negative/);

      expect(() =>
        validateJournalLines([
          { accountId: "acc-1", debitAmount: "10", creditAmount: "10" },
          { accountId: "acc-2", debitAmount: "0", creditAmount: "0" },
        ])
      ).toThrow(/both debit and credit/);
    });
  });

  describe("Accounting Periods & Two-Tier Lock Dates", () => {
    it("enforces closed periods, general lock date, and elevated admin lock date", () => {
      expect(() =>
        validatePostingDateAgainstLocks({
          transactionDate: "2026-12-15",
          periodStatus: "CLOSED",
          hasElevatedPeriodPermission: true,
        })
      ).toThrow(PeriodLockedError);

      // General lock blocks standard users, allows elevated users
      expect(() =>
        validatePostingDateAgainstLocks({
          transactionDate: "2026-11-30",
          generalLockDate: "2026-11-30",
          periodStatus: "OPEN",
          hasElevatedPeriodPermission: false,
        })
      ).toThrow(PeriodLockedError);

      expect(() =>
        validatePostingDateAgainstLocks({
          transactionDate: "2026-11-30",
          generalLockDate: "2026-11-30",
          periodStatus: "OPEN",
          hasElevatedPeriodPermission: true,
        })
      ).not.toThrow();

      // Elevated admin lock blocks everyone
      expect(() =>
        validatePostingDateAgainstLocks({
          transactionDate: "2026-10-31",
          generalLockDate: "2026-11-30",
          adminLockDate: "2026-10-31",
          periodStatus: "OPEN",
          hasElevatedPeriodPermission: true,
        })
      ).toThrow(PeriodLockedError);
    });
  });

  describe("Accounting API Authorization Enforcement", () => {
    it("rejects unauthenticated access across all accounting endpoints", async () => {
      const orgId = "00000000-0000-4000-8000-000000000001";
      const compId = "00000000-0000-4000-8000-000000000002";

      expect((await accountsGet(new Request(`http://127.0.0.1:3000/api/accounting/accounts?organizationId=${orgId}&companyId=${compId}`))).status).toBe(401);
      expect((await accountsPost(new Request("http://127.0.0.1:3000/api/accounting/accounts", { method: "POST", body: JSON.stringify({ organizationId: orgId, companyId: compId, code: "1000", name: "Cash", category: "ASSET", subtype: "Cash" }) }))).status).toBe(401);
      expect((await journalsGet(new Request(`http://127.0.0.1:3000/api/accounting/journals?organizationId=${orgId}&companyId=${compId}`))).status).toBe(401);
      expect((await journalsPost(new Request("http://127.0.0.1:3000/api/accounting/journals", { method: "POST", body: JSON.stringify({ organizationId: orgId, companyId: compId, transactionDate: "2026-12-21", description: "Test", lines: [{ accountId: orgId, debitAmount: 10, creditAmount: 0 }, { accountId: compId, debitAmount: 0, creditAmount: 10 }] }) }))).status).toBe(401);
      expect((await journalPostRoute(new Request("http://127.0.0.1:3000/api/accounting/journals/1/post", { method: "POST", body: JSON.stringify({ organizationId: orgId, companyId: compId, idempotencyKey: "idem-1" }) }), { params: Promise.resolve({ id: orgId }) })).status).toBe(401);
      expect((await journalReverseRoute(new Request("http://127.0.0.1:3000/api/accounting/journals/1/reverse", { method: "POST", body: JSON.stringify({ organizationId: orgId, companyId: compId, reversalDate: "2026-12-21", reversalReason: "Correction", idempotencyKey: "idem-2" }) }), { params: Promise.resolve({ id: orgId }) })).status).toBe(401);
      expect((await ledgerGet(new Request(`http://127.0.0.1:3000/api/accounting/ledger?organizationId=${orgId}&companyId=${compId}`))).status).toBe(401);
      expect((await periodsGet(new Request(`http://127.0.0.1:3000/api/accounting/periods?organizationId=${orgId}&companyId=${compId}`))).status).toBe(401);
      expect((await periodsPost(new Request("http://127.0.0.1:3000/api/accounting/periods", { method: "POST", body: JSON.stringify({ action: "generate", organizationId: orgId, companyId: compId, fiscalYear: 2026 }) }))).status).toBe(401);
    });
  });
});
