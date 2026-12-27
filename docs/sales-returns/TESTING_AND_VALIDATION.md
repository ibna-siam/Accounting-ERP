# Phase 16: Testing & Validation

**Test Suite:** `src/__tests__/sales-returns.test.ts`

## Automated Tests (5 Tests in `sales-returns.test.ts`)
1. **Return Eligibility Engine:** Verifies remaining returnable quantity across prior/pending RMAs and enforces configured `return_window_days`.
2. **Restocking Fees & Credit Calculations:** Verifies `decimal.js` subtotal, tax, restocking fee %, handling fee, net credit, and fee cap validation.
3. **Mixed-Disposition Inspection Quantities:** Verifies 5 received units split across `3 RESTOCK + 1 QUARANTINE + 1 WRITE_OFF` and blocks inspecting more than received.
4. **RMA & Refund Lifecycle State Machines:** Validates full lifecycle transitions and rejects illegal state jumps (`DRAFT → PROCESSED`, `PENDING_APPROVAL → PROCESSED`, double reversal).
5. **RBAC & API Guards:** Verifies all 11 `sales_returns.*` permissions in `PERMISSION_CATALOG` and `400` validation guards across `/api/sales-returns/*`.
