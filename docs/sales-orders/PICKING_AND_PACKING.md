# Phase 15: Warehouse Picking & Packing

**Source File:** `src/server/sales-orders/fulfillment-service.ts`

- **Picking (`createPickList`, `recordPickProgress`):** Generates sequential `PICK-` lists from `CONFIRMED` / `PARTIALLY_FULFILLED` orders, supports partial picking and shortage recording, prevents over-picking beyond ordered quantities, and updates `sales_order_lines.quantity_picked`.
- **Packing (`createShipmentPackage`):** Supports single or multiple packages per order, optional weight (`weight_kg`) and dimensions (`dimensions_text`) without inventing measurements, updates `quantity_packed`, and supports printable Packing Slips (`docType=PACKING_SLIP`).
