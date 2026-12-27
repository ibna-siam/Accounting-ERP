import { describe, expect, it } from "vitest";
import { GET as getConfig, POST as postConfig } from "@/app/api/tax/configuration/route";
import { GET as getPeriods, POST as postPeriods } from "@/app/api/tax/periods/route";
import { GET as getReports } from "@/app/api/tax/reports/route";
import { GET as getReturns, POST as postReturns } from "@/app/api/tax/returns/route";
import { GET as getTransactions, POST as postTransactions } from "@/app/api/tax/transactions/route";
import { GET as getWithholding, POST as postWithholding } from "@/app/api/tax/withholding/route";
import { PERMISSION_CATALOG } from "@/server/rbac/permissions";
import { maskTaxId } from "@/server/tax/configuration-withholding-service";
import {
  aggregateVatGstReturnBoxes,
  assertValidTaxPeriodTransition,
  assertValidTaxReturnTransition,
  calculateCentralizedTaxLine,
  calculateWithholdingTax,
  isTaxEffectiveOnDate,
} from "@/server/tax/engine";

describe("Phase 17: Tax Management, VAT/GST, Withholding Tax & RBAC", () => {
  it("evaluates effective-date boundaries and masks sensitive tax registration IDs", () => {
    expect(
      isTaxEffectiveOnDate({
        effectiveFrom: "2026-01-01",
        effectiveTo: "2026-12-31",
        transactionDate: "2026-06-15",
      })
    ).toBe(true);
    expect(
      isTaxEffectiveOnDate({
        effectiveFrom: "2026-01-01",
        effectiveTo: "2026-12-31",
        transactionDate: "2025-12-31",
      })
    ).toBe(false);
    expect(
      isTaxEffectiveOnDate({
        effectiveFrom: "2026-01-01",
        effectiveTo: "2026-06-30",
        transactionDate: "2026-07-01",
      })
    ).toBe(false);

    expect(maskTaxId("GB123456789")).toBe("*******6789");
    expect(maskTaxId("1234")).toBe("****");
    expect(maskTaxId(null)).toBeNull();
  });

  it("calculates EXCLUSIVE, INCLUSIVE, EXEMPT/ZERO_RATED tax lines, partial input recovery, and credit reversals", () => {
    // Exclusive output tax (15% on 1000.00)
    const excl = calculateCentralizedTaxLine({
      amountAfterDiscount: "1000.00",
      ratePercent: "15",
      treatment: "EXCLUSIVE",
      category: "STANDARD",
      direction: "OUTPUT",
    });
    expect(excl.taxableAmount).toBe("1000.0000");
    expect(excl.taxAmount).toBe("150.0000");
    expect(excl.grossAmount).toBe("1150.0000");

    // Inclusive output tax (20% on 120.00 gross => 100.00 net + 20.00 tax)
    const incl = calculateCentralizedTaxLine({
      amountAfterDiscount: "120.00",
      ratePercent: "20",
      treatment: "INCLUSIVE",
      category: "STANDARD",
      direction: "OUTPUT",
    });
    expect(incl.taxableAmount).toBe("100.0000");
    expect(incl.taxAmount).toBe("20.0000");
    expect(incl.grossAmount).toBe("120.0000");

    // Partial input tax recovery (60% recoverable on 200.00 tax => 120 recoverable, 80 non-recoverable)
    const partialInput = calculateCentralizedTaxLine({
      amountAfterDiscount: "1000.00",
      ratePercent: "20",
      treatment: "EXCLUSIVE",
      category: "STANDARD",
      direction: "INPUT",
      recoverablePercent: "60",
    });
    expect(partialInput.taxAmount).toBe("200.0000");
    expect(partialInput.recoverableTaxAmount).toBe("120.0000");
    expect(partialInput.nonRecoverableTaxAmount).toBe("80.0000");

    // Credit Note reversal negates taxable and tax amounts
    const creditReversal = calculateCentralizedTaxLine({
      amountAfterDiscount: "500.00",
      ratePercent: "10",
      treatment: "EXCLUSIVE",
      category: "STANDARD",
      direction: "OUTPUT",
      isReversal: true,
    });
    expect(creditReversal.taxableAmount).toBe("-500.0000");
    expect(creditReversal.taxAmount).toBe("-50.0000");
    expect(creditReversal.grossAmount).toBe("-550.0000");

    // Zero-rated and Exempt produce 0 tax even if rate passed
    const zeroRated = calculateCentralizedTaxLine({
      amountAfterDiscount: "250.00",
      ratePercent: "0",
      treatment: "EXCLUSIVE",
      category: "ZERO_RATED",
      direction: "OUTPUT",
    });
    expect(zeroRated.taxableAmount).toBe("250.0000");
    expect(zeroRated.taxAmount).toBe("0.0000");

    expect(() =>
      calculateCentralizedTaxLine({
        amountAfterDiscount: "-10",
        ratePercent: "15",
        treatment: "EXCLUSIVE",
        category: "STANDARD",
        direction: "OUTPUT",
      })
    ).toThrow(/cannot be negative/i);
  });

  it("calculates deterministic withholding tax deductions", () => {
    const wht = calculateWithholdingTax({
      grossAmount: "2500.00",
      ratePercent: "7.5",
    });
    expect(wht.grossAmount).toBe("2500.0000");
    expect(wht.withheldAmount).toBe("187.5000");
    expect(wht.netSettlementAmount).toBe("2312.5000");

    expect(() => calculateWithholdingTax({ grossAmount: "0", ratePercent: "5" })).toThrow();
    expect(() => calculateWithholdingTax({ grossAmount: "100", ratePercent: "0" })).toThrow();
  });

  it("aggregates VAT/GST return boxes across output, recoverable input, credit reversals, and adjustments", () => {
    const boxes = aggregateVatGstReturnBoxes(
      [
        {
          direction: "OUTPUT",
          taxCategory: "STANDARD",
          taxableAmount: "10000.0000",
          taxAmount: "1500.0000",
          recoverableTaxAmount: "0.0000",
          nonRecoverableTaxAmount: "0.0000",
        },
        {
          direction: "OUTPUT",
          taxCategory: "STANDARD",
          taxableAmount: "-1000.0000", // Credit Note
          taxAmount: "-150.0000",
          recoverableTaxAmount: "0.0000",
          nonRecoverableTaxAmount: "0.0000",
        },
        {
          direction: "OUTPUT",
          taxCategory: "ZERO_RATED",
          taxableAmount: "2000.0000",
          taxAmount: "0.0000",
          recoverableTaxAmount: "0.0000",
          nonRecoverableTaxAmount: "0.0000",
        },
        {
          direction: "OUTPUT",
          taxCategory: "EXEMPT",
          taxableAmount: "500.0000",
          taxAmount: "0.0000",
          recoverableTaxAmount: "0.0000",
          nonRecoverableTaxAmount: "0.0000",
        },
        {
          direction: "INPUT",
          taxCategory: "STANDARD",
          taxableAmount: "4000.0000",
          taxAmount: "600.0000",
          recoverableTaxAmount: "500.0000",
          nonRecoverableTaxAmount: "100.0000",
        },
      ],
      [
        { direction: "INCREASE_LIABILITY", taxAmount: "50.0000" },
        { direction: "DECREASE_LIABILITY", taxAmount: "20.0000" },
      ]
    );

    expect(boxes.standardRatedSales).toBe("9000.0000");
    expect(boxes.zeroRatedSales).toBe("2000.0000");
    expect(boxes.exemptSales).toBe("500.0000");
    expect(boxes.outputTaxAmount).toBe("1350.0000");
    expect(boxes.standardRatedPurchases).toBe("4000.0000");
    expect(boxes.recoverableInputTax).toBe("500.0000");
    expect(boxes.nonRecoverableInputTax).toBe("100.0000");
    expect(boxes.adjustmentsAmount).toBe("30.0000");
    // Net = 1350 - 500 + 30 = 880 payable
    expect(boxes.netTaxPayable).toBe("880.0000");
    expect(boxes.netTaxRecoverable).toBe("0.0000");

    // Net recoverable scenario when input exceeds output
    const refundBoxes = aggregateVatGstReturnBoxes([
      {
        direction: "OUTPUT",
        taxCategory: "STANDARD",
        taxableAmount: "1000.0000",
        taxAmount: "150.0000",
        recoverableTaxAmount: "0.0000",
        nonRecoverableTaxAmount: "0.0000",
      },
      {
        direction: "INPUT",
        taxCategory: "STANDARD",
        taxableAmount: "3000.0000",
        taxAmount: "450.0000",
        recoverableTaxAmount: "450.0000",
        nonRecoverableTaxAmount: "0.0000",
      },
    ]);
    expect(refundBoxes.netTaxPayable).toBe("0.0000");
    expect(refundBoxes.netTaxRecoverable).toBe("300.0000");
  });

  it("enforces tax period and VAT/GST return lifecycle transitions", () => {
    expect(() => assertValidTaxPeriodTransition("OPEN", "IN_PREPARATION")).not.toThrow();
    expect(() => assertValidTaxPeriodTransition("IN_PREPARATION", "FINALIZED")).not.toThrow();
    expect(() => assertValidTaxPeriodTransition("FINALIZED", "REOPENED")).not.toThrow();
    expect(() => assertValidTaxPeriodTransition("REOPENED", "FINALIZED")).not.toThrow();
    expect(() => assertValidTaxPeriodTransition("OPEN", "REOPENED")).toThrow();
    expect(() => assertValidTaxPeriodTransition("FINALIZED", "OPEN")).toThrow();

    expect(() => assertValidTaxReturnTransition("DRAFT", "UNDER_REVIEW")).not.toThrow();
    expect(() => assertValidTaxReturnTransition("UNDER_REVIEW", "APPROVED")).not.toThrow();
    expect(() => assertValidTaxReturnTransition("APPROVED", "FINALIZED")).not.toThrow();
    expect(() => assertValidTaxReturnTransition("DRAFT", "FINALIZED")).toThrow();
    expect(() => assertValidTaxReturnTransition("FINALIZED", "DRAFT")).toThrow();
  });

  it("registers all 13 tax.* RBAC permissions and enforces API validation guards", async () => {
    const keys = PERMISSION_CATALOG.filter((p) => p.resource === "tax").map((p) => p.key);
    expect(keys.length).toBe(13);
    expect(keys).toContain("tax.registrations.manage");
    expect(keys).toContain("tax.codes.manage");
    expect(keys).toContain("tax.withholding.manage");
    expect(keys).toContain("tax.adjustments.approve");
    expect(keys).toContain("tax.periods.reopen");
    expect(keys).toContain("tax.returns.approve");
    expect(keys).toContain("tax.reconciliation.view");
    expect(keys).toContain("tax.export");

    expect((await getConfig(new Request("http://localhost/api/tax/configuration"))).status).toBe(400);
    expect((await getTransactions(new Request("http://localhost/api/tax/transactions"))).status).toBe(400);
    expect((await getWithholding(new Request("http://localhost/api/tax/withholding"))).status).toBe(400);
    expect((await getPeriods(new Request("http://localhost/api/tax/periods"))).status).toBe(400);
    expect((await getReturns(new Request("http://localhost/api/tax/returns"))).status).toBe(400);
    expect((await getReports(new Request("http://localhost/api/tax/reports"))).status).toBe(400);

    // PDF export missing returnId
    expect(
      (
        await getReports(
          new Request(
            "http://localhost/api/tax/reports?organizationId=00000000-0000-0000-0000-000000000001&companyId=00000000-0000-0000-0000-000000000002&format=pdf"
          )
        )
      ).status
    ).toBe(400);

    expect(
      (
        await postConfig(
          new Request("http://localhost/api/tax/configuration", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "invalid" }),
          })
        )
      ).status
    ).toBe(400);

    expect(
      (
        await postTransactions(
          new Request("http://localhost/api/tax/transactions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "create_adjustment" }),
          })
        )
      ).status
    ).toBe(400);

    expect(
      (
        await postWithholding(
          new Request("http://localhost/api/tax/withholding", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({}),
          })
        )
      ).status
    ).toBe(400);

    expect(
      (
        await postPeriods(
          new Request("http://localhost/api/tax/periods", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "reopen_period", reason: "no" }),
          })
        )
      ).status
    ).toBe(400);

    expect(
      (
        await postReturns(
          new Request("http://localhost/api/tax/returns", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "prepare" }),
          })
        )
      ).status
    ).toBe(400);
  });
});
