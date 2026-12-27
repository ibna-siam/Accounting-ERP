import { describe, expect, it, vi } from "vitest";
import { GET as budgetDetailGet, POST as budgetActionPost } from "@/app/api/budgets/[id]/route";
import { GET as compareGet } from "@/app/api/budgets/compare/route";
import { GET as controlsGet, POST as controlsPost } from "@/app/api/budgets/controls/route";
import { GET as exportGet } from "@/app/api/budgets/export/route";
import { GET as budgetsGet, POST as budgetsPost } from "@/app/api/budgets/route";
import { GET as varianceGet } from "@/app/api/budgets/variance/route";
import { toDecimal } from "@/lib/decimal";
import {
  allocateByPercentages,
  allocateByWeights,
  allocateEqual,
  assertValidBudgetTransition,
  buildFiscalPeriodKeys,
  evaluateBudgetVariance,
  parseBudgetCsv,
} from "@/server/budgets/calculations";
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

describe("Phase 12: Budgeting, Budget Controls & Budget-versus-Actual Analysis", () => {
  describe("Deterministic Budget Allocation & Rounding Reconciliation", () => {
    it("allocates equal monthly amounts and reconciles sub-cent remainders exactly", () => {
      const periods = buildFiscalPeriodKeys("2026-01-01", 12);
      expect(periods).toHaveLength(12);
      expect(periods[0]).toBe("2026-01");
      expect(periods[11]).toBe("2026-12");

      const dist = allocateEqual("100.0000", periods);
      const sum = dist.reduce((acc, item) => acc.plus(toDecimal(item.amount)), toDecimal(0));
      expect(sum.toFixed(4)).toBe("100.0000");
      expect(dist[0].amount).toBe("8.3333");
      expect(dist[11].amount).toBe("8.3337");
    });

    it("allocates by percentages and weights, and rejects percentages not summing to 100%", () => {
      const quarters = ["2026-01", "2026-02", "2026-03", "2026-04"];
      const byPct = allocateByPercentages("1000.0000", quarters, [10, 20, 30, 40]);
      expect(byPct.map((x) => x.amount)).toEqual(["100.0000", "200.0000", "300.0000", "400.0000"]);

      expect(() => allocateByPercentages("1000", quarters, [10, 20, 30, 30])).toThrow();

      const seasonal = allocateByWeights("1000.0000", quarters, [1, 1, 2, 6]);
      const sum = seasonal.reduce((acc, x) => acc.plus(toDecimal(x.amount)), toDecimal(0));
      expect(sum.toFixed(4)).toBe("1000.0000");
      expect(seasonal[3].amount).toBe("600.0000");
    });
  });

  describe("Variance & Threshold Evaluation", () => {
    it("applies distinct favorable/unfavorable conventions for INCOME vs EXPENSE and handles zero budget safely", () => {
      const revAbove = evaluateBudgetVariance({
        accountCategory: "INCOME",
        budgetAmount: "10000.0000",
        actualAmount: "12000.0000",
      });
      expect(revAbove.variance).toBe("2000.0000");
      expect(revAbove.favorability).toBe("FAVORABLE");

      const expOver = evaluateBudgetVariance({
        accountCategory: "EXPENSE",
        budgetAmount: "1000.0000",
        actualAmount: "1100.0000",
        warningThresholdPercent: 80,
        criticalThresholdPercent: 95,
      });
      expect(expOver.favorability).toBe("UNFAVORABLE");
      expect(expOver.thresholdStatus).toBe("OVER_BUDGET");
      expect(expOver.utilizationPercent).toBe("110.00");

      const expApproaching = evaluateBudgetVariance({
        accountCategory: "EXPENSE",
        budgetAmount: "1000.0000",
        actualAmount: "850.0000",
        warningThresholdPercent: 80,
        criticalThresholdPercent: 95,
      });
      expect(expApproaching.favorability).toBe("FAVORABLE");
      expect(expApproaching.thresholdStatus).toBe("APPROACHING");

      const zeroBud = evaluateBudgetVariance({
        accountCategory: "EXPENSE",
        budgetAmount: "0.0000",
        actualAmount: "50.0000",
      });
      expect(zeroBud.variancePercent).toBeNull();
      expect(zeroBud.utilizationPercent).toBeNull();
      expect(zeroBud.thresholdStatus).toBe("OVER_BUDGET");
    });
  });

  describe("Lifecycle State Machine & CSV Import Parser", () => {
    it("enforces DRAFT -> SUBMITTED -> APPROVED -> PUBLISHED and rejects invalid shortcuts", () => {
      expect(() => assertValidBudgetTransition("DRAFT", "SUBMITTED")).not.toThrow();
      expect(() => assertValidBudgetTransition("SUBMITTED", "APPROVED")).not.toThrow();
      expect(() => assertValidBudgetTransition("APPROVED", "PUBLISHED")).not.toThrow();
      expect(() => assertValidBudgetTransition("DRAFT", "PUBLISHED")).toThrow();
      expect(() => assertValidBudgetTransition("PUBLISHED", "DRAFT")).toThrow();
    });

    it("parses valid CSV lines and flags duplicates and invalid rows", () => {
      const csv = [
        "AccountCode,Period,Amount,Department,Notes",
        "6000,2026-01,2500.00,Ops,Rent",
        "6000,2026-01,2600.00,Ops,Duplicate",
        "6000,bad-period,100.00,Ops,Bad Date",
      ].join("\n");

      const parsed = parseBudgetCsv(csv);
      expect(parsed.rows).toHaveLength(1);
      expect(parsed.errors).toHaveLength(2);
      expect(parsed.rows[0].amount).toBe("2500.0000");
    });
  });

  describe("RBAC Catalog & API Auth / Validation Guards", () => {
    it("registers all 17 Phase 12 permissions and rejects unauthenticated (401) & invalid (400) requests", async () => {
      const required = [
        "budgets.view",
        "budgets.create",
        "budgets.update",
        "budgets.delete",
        "budgets.submit",
        "budgets.approve",
        "budgets.reject",
        "budgets.publish",
        "budgets.archive",
        "budgets.revise",
        "budgets.import",
        "budgets.export",
        "budgets.compare",
        "budgets.control.view",
        "budgets.control.manage",
        "budgets.control.override",
        "budgets.report.view",
      ];
      for (const perm of required) {
        expect(ALL_PERMISSION_KEYS).toContain(perm);
      }

      const qs = `organizationId=${ORG_ID}&companyId=${COMP_ID}`;
      const ctx = { params: Promise.resolve({ id: ENTITY_ID }) };

      expect((await budgetsGet(new Request(`http://localhost/api/budgets?${qs}`))).status).toBe(401);
      expect((await budgetDetailGet(new Request(`http://localhost/api/budgets/${ENTITY_ID}?${qs}`), ctx)).status).toBe(401);
      expect((await varianceGet(new Request(`http://localhost/api/budgets/variance?${qs}&budgetId=${ENTITY_ID}`))).status).toBe(401);
      expect((await compareGet(new Request(`http://localhost/api/budgets/compare?${qs}&baseBudgetId=${ENTITY_ID}&compareBudgetId=${ENTITY_ID}`))).status).toBe(401);
      expect((await controlsGet(new Request(`http://localhost/api/budgets/controls?${qs}`))).status).toBe(401);
      expect((await exportGet(new Request(`http://localhost/api/budgets/export?${qs}&budgetId=${ENTITY_ID}`))).status).toBe(401);

      expect((await budgetsPost(new Request("http://localhost/api/budgets", { method: "POST", body: "{}" }))).status).toBe(400);
      expect((await budgetActionPost(new Request(`http://localhost/api/budgets/${ENTITY_ID}`, { method: "POST", body: "{}" }), ctx)).status).toBe(400);
      expect((await controlsPost(new Request("http://localhost/api/budgets/controls", { method: "POST", body: "{}" }))).status).toBe(400);
    });
  });
});
