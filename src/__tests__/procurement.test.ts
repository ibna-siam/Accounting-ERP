import { describe, expect, it } from "vitest";
import { GET as getMatching, POST as postMatching } from "@/app/api/procurement/matching/route";
import { GET as getOrders, POST as postOrders } from "@/app/api/procurement/orders/route";
import { GET as getRequisitions } from "@/app/api/procurement/requisitions/route";
import {
  assertValidPoTransition,
  assertValidRequisitionTransition,
  compareSupplierQuotations,
  computeOpenCommitment,
  computePoTotals,
  evaluateThreeWayMatch,
} from "@/server/procurement/engine";
import { PERMISSION_CATALOG } from "@/server/rbac/permissions";

describe("Phase 14: Procurement Engine, 3-Way Matching, Commitments & RBAC", () => {
  it("computes PO totals accurately with discounts, taxes, and shipping", () => {
    const calc = computePoTotals(
      [
        { quantityOrdered: "10", unitPrice: "25.50", discountAmount: "5.00", taxRatePercent: "10" },
        { quantityOrdered: "4", unitPrice: "100", discountAmount: "0", taxRatePercent: "5" },
      ],
      "15.00"
    );
    // Line 1: gross 255 - 5 = 250, tax 25, total 275
    // Line 2: gross 400, tax 20, total 420
    expect(calc.subtotal).toBe("655.0000");
    expect(calc.discountTotal).toBe("5.0000");
    expect(calc.taxTotal).toBe("45.0000");
    expect(calc.shippingCharge).toBe("15.0000");
    expect(calc.totalAmount).toBe("710.0000");

    expect(() =>
      computePoTotals([{ quantityOrdered: "0", unitPrice: "10" }])
    ).toThrow(/greater than zero/i);
  });

  it("enforces requisition and purchase order lifecycle state machines", () => {
    expect(() => assertValidRequisitionTransition("DRAFT", "SUBMITTED")).not.toThrow();
    expect(() => assertValidRequisitionTransition("SUBMITTED", "APPROVED")).not.toThrow();
    expect(() => assertValidRequisitionTransition("APPROVED", "CONVERTED")).not.toThrow();
    expect(() => assertValidRequisitionTransition("CONVERTED", "DRAFT")).toThrow();
    expect(() => assertValidRequisitionTransition("DRAFT", "CONVERTED")).toThrow();

    expect(() => assertValidPoTransition("DRAFT", "SUBMITTED")).not.toThrow();
    expect(() => assertValidPoTransition("SUBMITTED", "APPROVED")).not.toThrow();
    expect(() => assertValidPoTransition("APPROVED", "ISSUED")).not.toThrow();
    expect(() => assertValidPoTransition("ISSUED", "PARTIALLY_RECEIVED")).not.toThrow();
    expect(() => assertValidPoTransition("PARTIALLY_RECEIVED", "RECEIVED")).not.toThrow();
    expect(() => assertValidPoTransition("DRAFT", "ISSUED")).toThrow();
    expect(() => assertValidPoTransition("CANCELLED", "APPROVED")).toThrow();
  });

  it("calculates open purchase commitments without double-counting billed expenditure", () => {
    // Draft & Submitted carry zero approved commitment
    expect(computeOpenCommitment({ poTotalAmount: "1000", billedValue: "0", status: "DRAFT" })).toBe("0.0000");
    expect(computeOpenCommitment({ poTotalAmount: "1000", billedValue: "0", status: "SUBMITTED" })).toBe("0.0000");
    expect(computeOpenCommitment({ poTotalAmount: "1000", billedValue: "0", status: "CANCELLED" })).toBe("0.0000");

    // Approved / Issued PO carries unbilled remainder
    expect(computeOpenCommitment({ poTotalAmount: "1000", billedValue: "0", status: "APPROVED" })).toBe("1000.0000");
    expect(computeOpenCommitment({ poTotalAmount: "1000", billedValue: "400", status: "ISSUED" })).toBe("600.0000");
    expect(computeOpenCommitment({ poTotalAmount: "1000", billedValue: "1000", status: "RECEIVED" })).toBe("0.0000");
  });

  it("evaluates three-way matches accurately with quantity, price, and over-billing tolerances", () => {
    // Exact match
    const exact = evaluateThreeWayMatch({
      orderedQty: "10",
      receivedQty: "10",
      billedQty: "10",
      poAmount: "1000",
      billAmount: "1000",
      qtyTolerancePercent: "0",
      priceTolerancePercent: "2",
      amountToleranceValue: "5",
    });
    expect(exact.status).toBe("MATCHED");
    expect(exact.withinTolerance).toBe(true);

    // Within 2% price tolerance
    const withinTol = evaluateThreeWayMatch({
      orderedQty: "10",
      receivedQty: "10",
      billedQty: "10",
      poAmount: "1000",
      billAmount: "1015",
      qtyTolerancePercent: "0",
      priceTolerancePercent: "2",
      amountToleranceValue: "5",
    });
    expect(withinTol.status).toBe("MATCHED");
    expect(withinTol.withinTolerance).toBe(true);

    // Price mismatch outside tolerance
    const priceMismatch = evaluateThreeWayMatch({
      orderedQty: "10",
      receivedQty: "10",
      billedQty: "10",
      poAmount: "1000",
      billAmount: "1100",
      qtyTolerancePercent: "0",
      priceTolerancePercent: "2",
      amountToleranceValue: "5",
    });
    expect(priceMismatch.status).toBe("PRICE_MISMATCH");
    expect(priceMismatch.withinTolerance).toBe(false);

    // Over-billed quantity
    const overBilled = evaluateThreeWayMatch({
      orderedQty: "10",
      receivedQty: "10",
      billedQty: "12",
      poAmount: "1000",
      billAmount: "1200",
      qtyTolerancePercent: "0",
      priceTolerancePercent: "2",
      amountToleranceValue: "5",
    });
    expect(overBilled.status).toBe("OVER_BILLED");
    expect(overBilled.withinTolerance).toBe(false);
  });

  it("compares supplier quotations accurately and distinguishes missing fields from zero", () => {
    const ranked = compareSupplierQuotations([
      {
        id: "q2",
        supplierId: "s2",
        supplierName: "Beta Supply",
        quotationReference: "QT-2",
        currencyCode: "USD",
        totalAmount: "1200.0000",
        discountTotal: "0.0000",
        taxTotal: "100.0000",
        deliveryCharge: "50.0000",
        estimatedDeliveryDays: null,
        paymentTermsDays: 30,
        validUntil: "2026-12-31",
        status: "RECORDED",
      },
      {
        id: "q1",
        supplierId: "s1",
        supplierName: "Alpha Corp",
        quotationReference: "QT-1",
        currencyCode: "USD",
        totalAmount: "1050.0000",
        discountTotal: "50.0000",
        taxTotal: "100.0000",
        deliveryCharge: "0.0000",
        estimatedDeliveryDays: 5,
        paymentTermsDays: null,
        validUntil: "2026-12-31",
        status: "RECORDED",
      },
    ]);

    expect(ranked[0].supplierName).toBe("Alpha Corp");
    expect(ranked[0].rankByPrice).toBe(1);
    expect(ranked[0].varianceFromLowest).toBe("0.0000");
    expect(ranked[0].hasDeliveryEstimate).toBe(true);
    expect(ranked[0].hasPaymentTerms).toBe(false);
    expect(ranked[1].varianceFromLowest).toBe("150.0000");
    expect(ranked[1].hasDeliveryEstimate).toBe(false);
  });

  it("registers all 20 procurement.* RBAC permissions and enforces API validation guards", async () => {
    const procKeys = PERMISSION_CATALOG.filter((p) => p.resource === "procurement").map((p) => p.key);
    expect(procKeys.length).toBeGreaterThanOrEqual(20);
    expect(procKeys).toContain("procurement.orders.approve");
    expect(procKeys).toContain("procurement.receipts.post");
    expect(procKeys).toContain("procurement.matching.override");

    const r1 = await getOrders(new Request("http://localhost/api/procurement/orders"));
    expect(r1.status).toBe(400);

    const r2 = await getRequisitions(new Request("http://localhost/api/procurement/requisitions"));
    expect(r2.status).toBe(400);

    const r3 = await getMatching(new Request("http://localhost/api/procurement/matching"));
    expect(r3.status).toBe(400);

    const r4 = await postOrders(
      new Request("http://localhost/api/procurement/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lines: [] }),
      })
    );
    expect(r4.status).toBe(400);

    const r5 = await postMatching(
      new Request("http://localhost/api/procurement/matching", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "invalid" }),
      })
    );
    expect(r5.status).toBe(400);
  });
});
