import { describe, expect, it } from "vitest";
import { GET as getItems, POST as postItems } from "@/app/api/inventory/items/route";
import { GET as getReports } from "@/app/api/inventory/reports/route";
import {
  assertValidCountTransition,
  assertValidTransferTransition,
  computeFifoIssue,
  computeInventoryAgingBuckets,
  computeWeightedAverageIssue,
  computeWeightedAverageReceipt,
  convertToBaseUnit,
} from "@/server/inventory/costing-engine";
import { PERMISSION_CATALOG } from "@/server/rbac/permissions";

describe("Phase 13: Inventory Costing Engine, State Machines & RBAC", () => {
  it("converts units deterministically and rejects non-positive factors", () => {
    expect(convertToBaseUnit("2.5", "12")).toBe("30.0000");
    expect(convertToBaseUnit("3", "0.333333")).toBe("1.0000");
    expect(() => convertToBaseUnit("0", "12")).toThrow();
    expect(() => convertToBaseUnit("5", "-1")).toThrow();
  });

  it("computes FIFO multi-layer & partial consumption accurately and blocks negative stock", () => {
    const layers = [
      {
        id: "layer-1",
        receiptDate: "2026-01-01",
        remainingQuantity: "10.0000",
        unitCost: "5.00000000",
        remainingValue: "50.0000",
      },
      {
        id: "layer-2",
        receiptDate: "2026-01-10",
        remainingQuantity: "10.0000",
        unitCost: "7.50000000",
        remainingValue: "75.0000",
      },
    ];

    const res = computeFifoIssue({ layers, issueQty: "14" });
    expect(res.consumptions).toHaveLength(2);
    expect(res.consumptions[0]).toMatchObject({
      layerId: "layer-1",
      consumedQuantity: "10.0000",
      consumedValue: "50.0000",
      newRemainingQuantity: "0.0000",
      exhausted: true,
    });
    expect(res.consumptions[1]).toMatchObject({
      layerId: "layer-2",
      consumedQuantity: "4.0000",
      consumedValue: "30.0000",
      newRemainingQuantity: "6.0000",
      newRemainingValue: "45.0000",
      exhausted: false,
    });
    expect(res.totalCost).toBe("80.0000");

    // Blocking insufficient stock
    expect(() => computeFifoIssue({ layers, issueQty: "25" })).toThrow(/Insufficient FIFO/i);
  });

  it("computes perpetual Moving Weighted Average on receipt & issue with zero-dust full drain", () => {
    const r1 = computeWeightedAverageReceipt({
      existingQty: "0",
      existingValue: "0",
      receiptQty: "3",
      receiptUnitCost: "10",
    });
    expect(r1.newQty).toBe("3.0000");
    expect(r1.newValue).toBe("30.0000");
    expect(r1.newAverageUnitCost).toBe("10.00000000");

    const r2 = computeWeightedAverageReceipt({
      existingQty: r1.newQty,
      existingValue: r1.newValue,
      receiptQty: "3",
      receiptUnitCost: "11",
    });
    expect(r2.newQty).toBe("6.0000");
    expect(r2.newValue).toBe("63.0000");
    expect(r2.newAverageUnitCost).toBe("10.50000000");

    // Partial issue
    const i1 = computeWeightedAverageIssue({
      existingQty: r2.newQty,
      existingValue: r2.newValue,
      currentAverageUnitCost: r2.newAverageUnitCost,
      issueQty: "2",
    });
    expect(i1.totalCost).toBe("21.0000");
    expect(i1.newQty).toBe("4.0000");
    expect(i1.newValue).toBe("42.0000");

    // Full drain leaves exact zero value
    const i2 = computeWeightedAverageIssue({
      existingQty: i1.newQty,
      existingValue: i1.newValue,
      currentAverageUnitCost: i1.newAverageUnitCost,
      issueQty: "4",
    });
    expect(i2.totalCost).toBe("42.0000");
    expect(i2.newQty).toBe("0.0000");
    expect(i2.newValue).toBe("0.0000");

    // Negative stock blocked by default
    expect(() =>
      computeWeightedAverageIssue({
        existingQty: "1",
        existingValue: "10",
        currentAverageUnitCost: "10",
        issueQty: "2",
      })
    ).toThrow(/Insufficient stock/i);
  });

  it("calculates defensible FIFO receipt-layer aging buckets", () => {
    const aging = computeInventoryAgingBuckets({
      asOfDate: "2026-06-30",
      layers: [
        { receiptDate: "2026-06-15", remainingQuantity: "5", remainingValue: "50.0000" },
        { receiptDate: "2026-05-15", remainingQuantity: "4", remainingValue: "40.0000" },
        { receiptDate: "2026-04-15", remainingQuantity: "3", remainingValue: "30.0000" },
        { receiptDate: "2026-01-01", remainingQuantity: "2", remainingValue: "20.0000" },
      ],
    });
    expect(aging.bucket0To30Value).toBe("50.0000");
    expect(aging.bucket31To60Value).toBe("40.0000");
    expect(aging.bucket61To90Value).toBe("30.0000");
    expect(aging.bucket90PlusValue).toBe("20.0000");
    expect(aging.totalValue).toBe("140.0000");
  });

  it("enforces warehouse transfer and stock count lifecycle transitions", () => {
    expect(() => assertValidTransferTransition("IN_TRANSIT", "COMPLETED")).not.toThrow();
    expect(() => assertValidTransferTransition("COMPLETED", "IN_TRANSIT")).toThrow();
    expect(() => assertValidCountTransition("DRAFT", "SUBMITTED")).not.toThrow();
    expect(() => assertValidCountTransition("SUBMITTED", "APPROVED")).not.toThrow();
    expect(() => assertValidCountTransition("APPROVED", "POSTED")).not.toThrow();
    expect(() => assertValidCountTransition("DRAFT", "POSTED")).toThrow();
    expect(() => assertValidCountTransition("POSTED", "DRAFT")).toThrow();
  });

  it("registers all 21 inventory.* RBAC permissions and enforces API guards", async () => {
    const invKeys = PERMISSION_CATALOG.filter((p) => p.resource === "inventory").map((p) => p.key);
    expect(invKeys.length).toBeGreaterThanOrEqual(21);
    expect(invKeys).toContain("inventory.receipts.post");
    expect(invKeys).toContain("inventory.issues.post");
    expect(invKeys).toContain("inventory.reconciliation.view");

    const missingParamsRes = await getItems(new Request("http://localhost/api/inventory/items"));
    expect(missingParamsRes.status).toBe(400);

    const badPostRes = await postItems(
      new Request("http://localhost/api/inventory/items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sku: "" }),
      })
    );
    expect(badPostRes.status).toBe(400);

    const missingReportParams = await getReports(
      new Request("http://localhost/api/inventory/reports")
    );
    expect(missingReportParams.status).toBe(400);
  });
});
