import { describe, expect, it, vi } from "vitest";
import { GET as assetDetailGet, POST as assetActionPost } from "@/app/api/fixed-assets/[id]/route";
import { GET as categoriesGet, POST as categoriesPost } from "@/app/api/fixed-assets/categories/route";
import { GET as runsGet, POST as runsPost } from "@/app/api/fixed-assets/depreciation/runs/route";
import { POST as disposalsPost } from "@/app/api/fixed-assets/disposals/route";
import { GET as reconGet } from "@/app/api/fixed-assets/reconciliation/route";
import { GET as assetsGet, POST as assetsPost } from "@/app/api/fixed-assets/route";
import { validateJournalLines } from "@/server/accounting/posting-service";
import {
  buildDepreciationJournalLines,
  buildDirectAcquisitionJournalLines,
  buildDisposalJournalLines,
  calculatePeriodDepreciation,
  daysInCalendarMonth,
  generateDepreciationSchedule,
} from "@/server/fixed-assets/depreciation-engine";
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
const ASSET_ACC = "44444444-4444-4444-8444-444444444444";
const ACC_DEPR_ACC = "55555555-5555-4555-8555-555555555555";
const DEPR_EXP_ACC = "66666666-6666-4666-8666-666666666666";
const BANK_ACC = "77777777-7777-4777-8777-777777777777";
const GAIN_ACC = "88888888-8888-4888-8888-888888888888";
const LOSS_ACC = "99999999-9999-4999-8999-999999999999";

describe("Phase 11: Fixed Assets, Depreciation & Asset Management", () => {
  describe("Depreciation Calculation Engine", () => {
    it("computes Straight-Line schedule accurately and respects residual-value floor", () => {
      const schedule = generateDepreciationSchedule({
        capitalizedCost: "12000.0000",
        residualValue: "2000.0000",
        usefulLifeMonths: 10,
        depreciationMethod: "STRAIGHT_LINE",
        depreciationStartDate: "2026-01-01",
      });

      expect(schedule).toHaveLength(10);
      expect(schedule[0].depreciationExpense).toBe("1000.0000");
      expect(schedule[9].accumulatedDepreciation).toBe("10000.0000");
      expect(schedule[9].closingCarryingAmount).toBe("2000.0000");
    });

    it("computes Declining Balance & Double Declining Balance without dropping below residual value", () => {
      const ddb = calculatePeriodDepreciation({
        capitalizedCost: "12000.0000",
        residualValue: "1000.0000",
        accumulatedDepreciation: "0.0000",
        usefulLifeMonths: 24,
        depreciationMethod: "DOUBLE_DECLINING_BALANCE",
        depreciationStartDate: "2026-01-01",
        periodYear: 2026,
        periodMonth: 1,
      });
      // Monthly rate = 2 / 24 = 1/12 => 12000 / 12 = 1000.0000
      expect(ddb.depreciationExpense).toBe("1000.0000");
      expect(ddb.closingCarryingAmount).toBe("11000.0000");

      // Near-residual cap check
      const capped = calculatePeriodDepreciation({
        capitalizedCost: "12000.0000",
        residualValue: "1000.0000",
        accumulatedDepreciation: "10850.0000",
        usefulLifeMonths: 24,
        depreciationMethod: "DECLINING_BALANCE",
        decliningRatePercent: "50",
        depreciationStartDate: "2026-01-01",
        periodYear: 2026,
        periodMonth: 12,
      });
      expect(capped.depreciationExpense).toBe("47.9167"); // 1150 * 0.5 / 12 = 47.9167 <= 150 remaining
      expect(capped.isFullyDepreciated).toBe(false);
    });

    it("handles leap-year EXACT_DAYS proration and rejects invalid parameters", () => {
      expect(daysInCalendarMonth(2024, 2)).toBe(29);
      expect(daysInCalendarMonth(2026, 2)).toBe(28);

      const prorated = calculatePeriodDepreciation({
        capitalizedCost: "2900.0000",
        residualValue: "0.0000",
        accumulatedDepreciation: "0.0000",
        usefulLifeMonths: 10,
        depreciationMethod: "STRAIGHT_LINE",
        prorationPolicy: "EXACT_DAYS",
        depreciationStartDate: "2024-02-15", // 15..29 = 15 days out of 29
        periodYear: 2024,
        periodMonth: 2,
      });
      // Monthly = 290; 290 * 15 / 29 = 150.0000
      expect(prorated.depreciationExpense).toBe("150.0000");

      expect(() =>
        calculatePeriodDepreciation({
          capitalizedCost: "1000",
          residualValue: "0",
          accumulatedDepreciation: "0",
          usefulLifeMonths: 0,
          depreciationMethod: "STRAIGHT_LINE",
          depreciationStartDate: "2026-01-01",
          periodYear: 2026,
          periodMonth: 1,
        })
      ).toThrow();
    });
  });

  describe("Balanced GL Journal Builders (Acquisition, Depreciation & Disposal)", () => {
    it("produces balanced journals for Direct Acquisition and Grouped Depreciation Runs", () => {
      const acq = buildDirectAcquisitionJournalLines({
        assetAccountId: ASSET_ACC,
        creditAccountId: BANK_ACC,
        assetCode: "FA-0001",
        assetName: "Server Rack",
        cost: "8500.00",
      });
      expect(validateJournalLines(acq).totalDebitFixed).toBe("8500.0000");

      const depr = buildDepreciationJournalLines({
        periodKey: "2026-12",
        items: [
          {
            assetCode: "FA-0001",
            depreciationExpenseAccountId: DEPR_EXP_ACC,
            accumulatedDepreciationAccountId: ACC_DEPR_ACC,
            depreciationAmount: "250.0000",
          },
          {
            assetCode: "FA-0002",
            depreciationExpenseAccountId: DEPR_EXP_ACC,
            accumulatedDepreciationAccountId: ACC_DEPR_ACC,
            depreciationAmount: "150.0000",
          },
        ],
      });
      const vDepr = validateJournalLines(depr);
      expect(vDepr.totalDebitFixed).toBe("400.0000");
      expect(vDepr.totalCreditFixed).toBe("400.0000");
    });

    it("produces balanced journals for Disposal with Gain, Disposal with Loss, and Zero-Proceeds Write-Off", () => {
      // Gain: Cost 10000, AccDepr 6000 (NBV 4000), Proceeds 5500 -> Gain 1500
      const gainDisp = buildDisposalJournalLines({
        assetCode: "FA-0001",
        assetName: "Laptop",
        capitalizedCost: "10000.0000",
        accumulatedDepreciation: "6000.0000",
        proceeds: "5500.0000",
        assetAccountId: ASSET_ACC,
        accumulatedDepreciationAccountId: ACC_DEPR_ACC,
        proceedsAccountId: BANK_ACC,
        disposalGainAccountId: GAIN_ACC,
        disposalLossAccountId: LOSS_ACC,
      });
      expect(gainDisp.netBookValue).toBe("4000.0000");
      expect(gainDisp.gainOrLoss).toBe("1500.0000");
      expect(validateJournalLines(gainDisp.lines).totalDebitFixed).toBe("11500.0000");

      // Loss / Write-Off: Cost 10000, AccDepr 6000 (NBV 4000), Proceeds 0 -> Loss -4000
      const writeOff = buildDisposalJournalLines({
        assetCode: "FA-0002",
        assetName: "Damaged Printer",
        capitalizedCost: "10000.0000",
        accumulatedDepreciation: "6000.0000",
        proceeds: "0.0000",
        assetAccountId: ASSET_ACC,
        accumulatedDepreciationAccountId: ACC_DEPR_ACC,
        disposalGainAccountId: GAIN_ACC,
        disposalLossAccountId: LOSS_ACC,
      });
      expect(writeOff.gainOrLoss).toBe("-4000.0000");
      expect(validateJournalLines(writeOff.lines).totalDebitFixed).toBe("10000.0000");
    });
  });

  describe("RBAC Catalog & API Auth / Validation Guards", () => {
    it("registers all Phase 11 permissions and rejects unauthenticated (401) & invalid (400) requests", async () => {
      const required = [
        "fixed_assets.view",
        "fixed_assets.create",
        "fixed_assets.categories.view",
        "fixed_assets.categories.manage",
        "fixed_assets.acquisition.capitalize",
        "fixed_assets.depreciation.view",
        "fixed_assets.depreciation.post",
        "fixed_assets.depreciation.reverse",
        "fixed_assets.disposal.create",
        "fixed_assets.disposal.reverse",
        "fixed_assets.transfer.manage",
        "fixed_assets.adjustments.manage",
        "fixed_assets.reconcile",
      ];
      for (const perm of required) {
        expect(ALL_PERMISSION_KEYS).toContain(perm);
      }

      const qs = `organizationId=${ORG_ID}&companyId=${COMP_ID}`;
      const ctx = { params: Promise.resolve({ id: ENTITY_ID }) };

      expect((await categoriesGet(new Request(`http://localhost/api/fixed-assets/categories?${qs}`))).status).toBe(401);
      expect((await assetsGet(new Request(`http://localhost/api/fixed-assets?${qs}`))).status).toBe(401);
      expect((await assetDetailGet(new Request(`http://localhost/api/fixed-assets/${ENTITY_ID}?${qs}`), ctx)).status).toBe(401);
      expect((await runsGet(new Request(`http://localhost/api/fixed-assets/depreciation/runs?${qs}`))).status).toBe(401);
      expect((await reconGet(new Request(`http://localhost/api/fixed-assets/reconciliation?${qs}`))).status).toBe(401);

      expect((await categoriesPost(new Request("http://localhost/api/fixed-assets/categories", { method: "POST", body: "{}" }))).status).toBe(400);
      expect((await assetsPost(new Request("http://localhost/api/fixed-assets", { method: "POST", body: "{}" }))).status).toBe(400);
      expect((await assetActionPost(new Request(`http://localhost/api/fixed-assets/${ENTITY_ID}`, { method: "POST", body: "{}" }), ctx)).status).toBe(400);
      expect((await runsPost(new Request("http://localhost/api/fixed-assets/depreciation/runs", { method: "POST", body: "{}" }))).status).toBe(400);
      expect((await disposalsPost(new Request("http://localhost/api/fixed-assets/disposals", { method: "POST", body: "{}" }))).status).toBe(400);
    });
  });
});
