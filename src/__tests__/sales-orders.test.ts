import { describe, expect, it } from "vitest";
import { GET as getFulfillment, POST as postFulfillment } from "@/app/api/sales-orders/fulfillment/route";
import { GET as getReports } from "@/app/api/sales-orders/reports/route";
import { GET as getReservations, POST as postReservations } from "@/app/api/sales-orders/reservations/route";
import { GET as getOrders, POST as postOrders } from "@/app/api/sales-orders/route";
import { PERMISSION_CATALOG } from "@/server/rbac/permissions";
import {
  assertValidSalesOrderTransition,
  assertValidShipmentTransition,
  computeAvailableQuantity,
  computeReservableQuantity,
  computeSalesOrderTotals,
} from "@/server/sales-orders/engine";

describe("Phase 15: Sales Order Engine, Stock Reservations, Fulfillment & RBAC", () => {
  it("computes sales order totals accurately with discounts, taxes, and shipping", () => {
    const calc = computeSalesOrderTotals(
      [
        { quantityOrdered: "5", unitPrice: "40.00", discountAmount: "10.00", taxRatePercent: "10" },
        { quantityOrdered: "2", unitPrice: "75.00", discountAmount: "0", taxRatePercent: "0" },
      ],
      "20.00"
    );
    // Line 1: gross 200 - 10 = 190, tax 19, total 209
    // Line 2: gross 150, tax 0, total 150
    expect(calc.subtotal).toBe("350.0000");
    expect(calc.discountTotal).toBe("10.0000");
    expect(calc.taxTotal).toBe("19.0000");
    expect(calc.shippingCharge).toBe("20.0000");
    expect(calc.totalAmount).toBe("379.0000");
  });

  it("enforces sales order and shipment lifecycle state machines", () => {
    expect(() => assertValidSalesOrderTransition("DRAFT", "SUBMITTED")).not.toThrow();
    expect(() => assertValidSalesOrderTransition("SUBMITTED", "APPROVED")).not.toThrow();
    expect(() => assertValidSalesOrderTransition("APPROVED", "CONFIRMED")).not.toThrow();
    expect(() => assertValidSalesOrderTransition("CONFIRMED", "PARTIALLY_FULFILLED")).not.toThrow();
    expect(() => assertValidSalesOrderTransition("PARTIALLY_FULFILLED", "FULFILLED")).not.toThrow();
    expect(() => assertValidSalesOrderTransition("FULFILLED", "INVOICED")).not.toThrow();
    expect(() => assertValidSalesOrderTransition("INVOICED", "CLOSED")).not.toThrow();

    expect(() => assertValidSalesOrderTransition("DRAFT", "FULFILLED")).toThrow();
    expect(() => assertValidSalesOrderTransition("CANCELLED", "CONFIRMED")).toThrow();
    expect(() => assertValidSalesOrderTransition("CLOSED", "DRAFT")).toThrow();

    expect(() => assertValidShipmentTransition("DISPATCHED", "DELIVERED")).not.toThrow();
    expect(() => assertValidShipmentTransition("DISPATCHED", "FAILED")).not.toThrow();
    expect(() => assertValidShipmentTransition("DELIVERED", "RETURNED")).not.toThrow();
    expect(() => assertValidShipmentTransition("RETURNED", "DELIVERED")).toThrow();
  });

  it("computes available quantity and partial stock reservations without over-reserving", () => {
    expect(computeAvailableQuantity("100", "35")).toBe("65.0000");
    expect(computeAvailableQuantity("10", "15")).toBe("0.0000");

    // Full reservation when sufficient stock exists
    const full = computeReservableQuantity({
      quantityOrdered: "20",
      alreadyReserved: "0",
      alreadyShipped: "0",
      availableInWarehouse: "50",
    });
    expect(full.reservableQty).toBe("20.0000");
    expect(full.shortageQty).toBe("0.0000");

    // Partial reservation when stock is insufficient
    const partial = computeReservableQuantity({
      quantityOrdered: "20",
      alreadyReserved: "5",
      alreadyShipped: "5",
      availableInWarehouse: "6",
    });
    expect(partial.remainingNeeded).toBe("10.0000");
    expect(partial.reservableQty).toBe("6.0000");
    expect(partial.shortageQty).toBe("4.0000");

    // Rejects requesting more than remaining unreserved quantity
    expect(() =>
      computeReservableQuantity({
        quantityOrdered: "10",
        alreadyReserved: "8",
        alreadyShipped: "0",
        availableInWarehouse: "100",
        requestedQty: "5",
      })
    ).toThrow(/remaining unreserved/i);
  });

  it("registers all 14 sales_orders.* RBAC permissions and enforces API validation guards", async () => {
    const soKeys = PERMISSION_CATALOG.filter((p) => p.resource === "sales_orders").map((p) => p.key);
    expect(soKeys.length).toBeGreaterThanOrEqual(14);
    expect(soKeys).toContain("sales_orders.reservations.manage");
    expect(soKeys).toContain("sales_orders.shipments.dispatch");
    expect(soKeys).toContain("sales_orders.invoice.generate");

    const r1 = await getOrders(new Request("http://localhost/api/sales-orders"));
    expect(r1.status).toBe(400);

    const r2 = await getReservations(new Request("http://localhost/api/sales-orders/reservations"));
    expect(r2.status).toBe(400);

    const r3 = await getFulfillment(new Request("http://localhost/api/sales-orders/fulfillment"));
    expect(r3.status).toBe(400);

    const r4 = await getReports(new Request("http://localhost/api/sales-orders/reports"));
    expect(r4.status).toBe(400);

    const r5 = await postOrders(
      new Request("http://localhost/api/sales-orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lines: [] }),
      })
    );
    expect(r5.status).toBe(400);

    const r6 = await postReservations(
      new Request("http://localhost/api/sales-orders/reservations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "bad" }),
      })
    );
    expect(r6.status).toBe(400);

    const r7 = await postFulfillment(
      new Request("http://localhost/api/sales-orders/fulfillment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "bad" }),
      })
    );
    expect(r7.status).toBe(400);
  });
});
