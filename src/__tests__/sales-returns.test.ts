import { describe, expect, it } from "vitest";
import { GET as getRefunds, POST as postRefunds } from "@/app/api/sales-returns/refunds/route";
import { GET as getReports } from "@/app/api/sales-returns/reports/route";
import { GET as getReturns, POST as postReturns } from "@/app/api/sales-returns/route";
import { PERMISSION_CATALOG } from "@/server/rbac/permissions";
import {
  assertValidRefundTransition,
  assertValidReturnTransition,
  computeReturnCreditTotals,
  evaluateReturnEligibility,
  validateInspectionDispositionQty,
} from "@/server/sales-returns/engine";

describe("Phase 16: Customer Returns, Eligibility, Dispositions, Refunds & RBAC", () => {
  it("evaluates deterministic return eligibility across quantities and return window", () => {
    // Eligible return
    const ok = evaluateReturnEligibility({
      originalQuantity: "10",
      previouslyReturnedQuantity: "3",
      activePendingQuantity: "2",
      requestedQuantity: "5",
      originalTransactionDate: "2026-06-01",
      returnRequestDate: "2026-06-20",
      returnWindowDays: 30,
    });
    expect(ok.eligible).toBe(true);
    expect(ok.remainingReturnableQuantity).toBe("5.0000");

    // Exceeds remaining returnable quantity
    const excess = evaluateReturnEligibility({
      originalQuantity: "10",
      previouslyReturnedQuantity: "6",
      activePendingQuantity: "2",
      requestedQuantity: "3",
      originalTransactionDate: "2026-06-01",
      returnRequestDate: "2026-06-15",
      returnWindowDays: 30,
    });
    expect(excess.eligible).toBe(false);
    expect(excess.reason).toMatch(/exceeds remaining returnable/i);

    // Outside configured return window
    const expired = evaluateReturnEligibility({
      originalQuantity: "10",
      previouslyReturnedQuantity: "0",
      requestedQuantity: "2",
      originalTransactionDate: "2026-01-01",
      returnRequestDate: "2026-03-01",
      returnWindowDays: 30,
    });
    expect(expired.eligible).toBe(false);
    expect(expired.withinReturnWindow).toBe(false);
  });

  it("computes return credit totals with taxes, restocking fees, and handling charges", () => {
    const calc = computeReturnCreditTotals({
      lines: [
        { quantity: "5", unitPrice: "100.00", taxRatePercent: "10" }, // sub 500, tax 50
      ],
      restockingFeePercent: "10", // 50.0000
      handlingFeeAmount: "15.00",
    });
    expect(calc.subtotalAmount).toBe("500.0000");
    expect(calc.taxAdjustmentAmount).toBe("50.0000");
    expect(calc.restockingFeeAmount).toBe("50.0000");
    expect(calc.handlingFeeAmount).toBe("15.0000");
    expect(calc.netCreditAmount).toBe("485.0000");

    // Reject fees exceeding gross credit
    expect(() =>
      computeReturnCreditTotals({
        lines: [{ quantity: "1", unitPrice: "10.00" }],
        handlingFeeAmount: "20.00",
      })
    ).toThrow(/cannot exceed/i);
  });

  it("validates mixed-disposition inspection quantities against physically received stock", () => {
    // Customer returned 5 units: 3 restock + 1 quarantine + 1 write-off
    const step1 = validateInspectionDispositionQty({
      receivedQuantity: "5",
      alreadyInspectedQuantity: "0",
      dispositionQuantity: "3",
    });
    expect(step1).toBe("3.0000");

    const step2 = validateInspectionDispositionQty({
      receivedQuantity: "5",
      alreadyInspectedQuantity: step1,
      dispositionQuantity: "1",
    });
    expect(step2).toBe("4.0000");

    const step3 = validateInspectionDispositionQty({
      receivedQuantity: "5",
      alreadyInspectedQuantity: step2,
      dispositionQuantity: "1",
    });
    expect(step3).toBe("5.0000");

    // Cannot inspect more than received
    expect(() =>
      validateInspectionDispositionQty({
        receivedQuantity: "5",
        alreadyInspectedQuantity: step3,
        dispositionQuantity: "1",
      })
    ).toThrow(/exceeds remaining uninspected/i);
  });

  it("enforces RMA and customer refund lifecycle transitions", () => {
    expect(() => assertValidReturnTransition("DRAFT", "SUBMITTED")).not.toThrow();
    expect(() => assertValidReturnTransition("SUBMITTED", "APPROVED")).not.toThrow();
    expect(() => assertValidReturnTransition("APPROVED", "AWAITING_RECEIPT")).not.toThrow();
    expect(() => assertValidReturnTransition("AWAITING_RECEIPT", "RECEIVED")).not.toThrow();
    expect(() => assertValidReturnTransition("RECEIVED", "INSPECTED")).not.toThrow();
    expect(() => assertValidReturnTransition("INSPECTED", "PROCESSED")).not.toThrow();
    expect(() => assertValidReturnTransition("PROCESSED", "CLOSED")).not.toThrow();
    expect(() => assertValidReturnTransition("DRAFT", "PROCESSED")).toThrow();
    expect(() => assertValidReturnTransition("CLOSED", "DRAFT")).toThrow();

    expect(() => assertValidRefundTransition("PENDING_APPROVAL", "APPROVED")).not.toThrow();
    expect(() => assertValidRefundTransition("APPROVED", "PROCESSED")).not.toThrow();
    expect(() => assertValidRefundTransition("PROCESSED", "REVERSED")).not.toThrow();
    expect(() => assertValidRefundTransition("PENDING_APPROVAL", "PROCESSED")).toThrow();
    expect(() => assertValidRefundTransition("REVERSED", "PROCESSED")).toThrow();
  });

  it("registers all 11 sales_returns.* RBAC permissions and enforces API validation guards", async () => {
    const keys = PERMISSION_CATALOG.filter((p) => p.resource === "sales_returns").map((p) => p.key);
    expect(keys.length).toBeGreaterThanOrEqual(11);
    expect(keys).toContain("sales_returns.inspect");
    expect(keys).toContain("sales_returns.credit_note.generate");
    expect(keys).toContain("sales_returns.refunds.process");

    const r1 = await getReturns(new Request("http://localhost/api/sales-returns"));
    expect(r1.status).toBe(400);

    const r2 = await getRefunds(new Request("http://localhost/api/sales-returns/refunds"));
    expect(r2.status).toBe(400);

    const r3 = await getReports(new Request("http://localhost/api/sales-returns/reports"));
    expect(r3.status).toBe(400);

    const r4 = await postReturns(
      new Request("http://localhost/api/sales-returns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lines: [] }),
      })
    );
    expect(r4.status).toBe(400);

    const r5 = await postRefunds(
      new Request("http://localhost/api/sales-returns/refunds", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "invalid" }),
      })
    );
    expect(r5.status).toBe(400);
  });
});
