# Phase 15: Testing & Validation

**Test Suite:** `src/__tests__/sales-orders.test.ts`

## Automated Tests (4 Tests in `sales-orders.test.ts`)
1. **Sales Order Financial Math:** Exact `decimal.js` subtotal, line discounts, taxes, and shipping calculations.
2. **Order & Shipment State Machines:** Validates full happy-path lifecycle and rejects illegal transitions (`DRAFT → FULFILLED`, `CANCELLED → CONFIRMED`, `RETURNED → DELIVERED`, etc.).
3. **Stock Availability & Partial Reservations:** Verifies `Available = On-Hand - Active Reserved`, full & partial reservations, shortage calculation, and over-reservation rejection.
4. **RBAC & API Guards:** Verifies all 14 `sales_orders.*` permissions in `PERMISSION_CATALOG` and `400` validation guards across `/api/sales-orders/*`.
