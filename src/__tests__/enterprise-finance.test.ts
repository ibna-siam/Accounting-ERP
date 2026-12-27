import { describe, expect, it } from "vitest";
import { GET as getAdvanced, POST as postAdvanced } from "@/app/api/advanced-reports/route";
import { GET as getAudit } from "@/app/api/audit/route";
import { GET as getConsolidation, POST as postConsolidation } from "@/app/api/consolidation/route";
import { GET as getCurrencies, POST as postCurrencies } from "@/app/api/currencies/route";
import { GET as getPayroll, POST as postPayroll } from "@/app/api/payroll/route";
import { GET as getProjects, POST as postProjects } from "@/app/api/projects/route";
import { GET as getRecurring, POST as postRecurring } from "@/app/api/recurring/route";
import {
  aggregateConsolidatedCategoryTotals,
  assertValidPayrollRunTransition,
  calculateEmployeePayslip,
  calculateProjectProfitability,
  calculateRealizedFxGainLoss,
  calculateTimesheetAmounts,
  calculateUnrealizedFxRevaluation,
  computeDeterministicCashForecast,
  computeNextRecurrenceDate,
  convertForeignAmount,
} from "@/server/enterprise/engine";
import { PERMISSION_CATALOG } from "@/server/rbac/permissions";

describe("Consolidated Phase 19: Payroll, Multi-Currency, Projects, Automation, Consolidation & Advanced Reporting", () => {
  it("calculates payroll payslips and enforces lifecycle state transitions", () => {
    const slip = calculateEmployeePayslip({
      basicSalary: "5000",
      allowancesAmount: "500",
      deductionsAmount: "200",
      taxWithholdingPercent: "10",
      employerContributionPercent: "5",
    });
    expect(slip.grossPay).toBe("5500.0000");
    expect(slip.taxWithheld).toBe("550.0000");
    expect(slip.netPay).toBe("4750.0000");
    expect(slip.employerContribution).toBe("275.0000");

    expect(() =>
      calculateEmployeePayslip({ basicSalary: "100", deductionsAmount: "150" })
    ).toThrow(/cannot be negative/i);

    expect(() => assertValidPayrollRunTransition("DRAFT", "CALCULATED")).not.toThrow();
    expect(() => assertValidPayrollRunTransition("CALCULATED", "APPROVED")).not.toThrow();
    expect(() => assertValidPayrollRunTransition("APPROVED", "FINALIZED")).not.toThrow();
    expect(() => assertValidPayrollRunTransition("FINALIZED", "PAID")).not.toThrow();
    expect(() => assertValidPayrollRunTransition("DRAFT", "PAID")).toThrow();
    expect(() => assertValidPayrollRunTransition("PAID", "REVERSED")).toThrow();
  });

  it("performs exact multi-currency conversion, realized FX, and unrealized revaluation", () => {
    expect(convertForeignAmount({ foreignAmount: "1000", exchangeRate: "1.0875", decimals: 4 })).toBe(
      "1087.5000"
    );

    const arGain = calculateRealizedFxGainLoss({
      foreignAmount: "1000",
      bookingRate: "1.10",
      settlementRate: "1.15",
      side: "RECEIVABLE",
    });
    expect(arGain.realizedGainLoss).toBe("50.0000");
    expect(arGain.isGain).toBe(true);

    const apGain = calculateRealizedFxGainLoss({
      foreignAmount: "1000",
      bookingRate: "1.10",
      settlementRate: "1.05",
      side: "PAYABLE",
    });
    expect(apGain.realizedGainLoss).toBe("50.0000");
    expect(apGain.isGain).toBe(true);

    const reval = calculateUnrealizedFxRevaluation({
      foreignBalance: "2000",
      carryingFunctionalAmount: "2100",
      closingRate: "1.08",
    });
    expect(reval.revaluedFunctionalAmount).toBe("2160.0000");
    expect(reval.unrealizedGainLoss).toBe("60.0000");
  });

  it("calculates project timesheet costs, profitability, and cost-to-complete", () => {
    const ts = calculateTimesheetAmounts({
      hours: "7.5",
      billingRate: "150",
      costRate: "60",
      isBillable: true,
    });
    expect(ts.billableAmount).toBe("1125.0000");
    expect(ts.laborCostAmount).toBe("450.0000");

    const nonBill = calculateTimesheetAmounts({
      hours: "2",
      billingRate: "150",
      costRate: "60",
      isBillable: false,
    });
    expect(nonBill.billableAmount).toBe("0.0000");
    expect(nonBill.laborCostAmount).toBe("120.0000");

    const prof = calculateProjectProfitability({
      budgetAmount: "20000",
      estimatedCost: "15000",
      revenue: "18000",
      directLabor: "6000",
      directMaterial: "2000",
      directExpenses: "1000",
      overhead: "500",
    });
    expect(prof.totalActualCost).toBe("9500.0000");
    expect(prof.grossProfit).toBe("8500.0000");
    expect(prof.costToComplete).toBe("5500.0000");
    expect(prof.budgetVariance).toBe("10500.0000");
  });

  it("computes recurring schedule dates, consolidated eliminations, and deterministic cash forecasts", () => {
    expect(computeNextRecurrenceDate({ currentDate: "2026-01-15", frequency: "DAILY", intervalCount: 5 })).toBe("2026-01-20");
    expect(computeNextRecurrenceDate({ currentDate: "2026-01-15", frequency: "WEEKLY", intervalCount: 2 })).toBe("2026-01-29");
    expect(computeNextRecurrenceDate({ currentDate: "2026-01-15", frequency: "MONTHLY", intervalCount: 1 })).toBe("2026-02-15");
    expect(computeNextRecurrenceDate({ currentDate: "2026-01-15", frequency: "QUARTERLY", intervalCount: 1 })).toBe("2026-04-15");
    expect(computeNextRecurrenceDate({ currentDate: "2026-01-15", frequency: "YEARLY", intervalCount: 1 })).toBe("2027-01-15");

    const cons = aggregateConsolidatedCategoryTotals({
      memberBalances: [
        { assets: "10000", liabilities: "4000", equity: "5000", income: "3000", expenses: "2000", closingRate: "1", averageRate: "1" },
        { assets: "5000", liabilities: "2000", equity: "2500", income: "1000", expenses: "500", closingRate: "1.1", averageRate: "1.05" },
      ],
      eliminations: [
        { accountCategory: "ASSET", amount: "1000" },
        { accountCategory: "LIABILITY", amount: "1000" },
        { accountCategory: "INCOME", amount: "500" },
        { accountCategory: "EXPENSE", amount: "500" },
      ],
    });
    expect(cons.assets).toBe("14500.0000");
    expect(cons.liabilities).toBe("5200.0000");
    expect(cons.income).toBe("3550.0000");
    expect(cons.expenses).toBe("2025.0000");
    expect(cons.netIncome).toBe("1525.0000");

    const forecast = computeDeterministicCashForecast({
      openingCash: "10000",
      expectedReceivables: "4000",
      expectedPayables: "2500",
      upcomingPayroll: "3000",
      recurringNetFlow: "-500",
    });
    expect(forecast.projectedClosingCash).toBe("8000.0000");
  });

  it("registers all Phase 19 RBAC permissions and enforces API validation guards", async () => {
    const resources = ["payroll", "currency", "projects", "automation", "consolidation", "compliance"];
    for (const r of resources) {
      expect(PERMISSION_CATALOG.some((p) => p.resource === r)).toBe(true);
    }

    expect((await getPayroll(new Request("http://localhost/api/payroll"))).status).toBe(400);
    expect((await getCurrencies(new Request("http://localhost/api/currencies"))).status).toBe(400);
    expect((await getProjects(new Request("http://localhost/api/projects"))).status).toBe(400);
    expect((await getRecurring(new Request("http://localhost/api/recurring"))).status).toBe(400);
    expect((await getConsolidation(new Request("http://localhost/api/consolidation"))).status).toBe(400);
    expect((await getAdvanced(new Request("http://localhost/api/advanced-reports"))).status).toBe(400);
    expect((await getAudit(new Request("http://localhost/api/audit"))).status).toBe(400);

    for (const [fn, url] of [
      [postPayroll, "http://localhost/api/payroll"],
      [postCurrencies, "http://localhost/api/currencies"],
      [postProjects, "http://localhost/api/projects"],
      [postRecurring, "http://localhost/api/recurring"],
      [postConsolidation, "http://localhost/api/consolidation"],
      [postAdvanced, "http://localhost/api/advanced-reports"],
    ] as const) {
      const res = await fn(
        new Request(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "invalid" }),
        })
      );
      expect(res.status).toBe(400);
    }
  });
});
