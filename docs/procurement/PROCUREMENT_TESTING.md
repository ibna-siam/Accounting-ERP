# Phase 14: Procurement Testing & Verification

**Test Suite:** `src/__tests__/procurement.test.ts`

## Automated Tests (6 Tests in `procurement.test.ts`)
1. **PO Financial Calculations:** Exact `decimal.js` subtotal, line discounts, taxes, shipping, and non-positive quantity rejection.
2. **Lifecycle State Machines:** Valid and invalid transitions for Purchase Requisitions and Purchase Orders.
3. **Budget Commitment Math:** Zero commitment on drafts/requisitions/cancelled POs, exact unbilled remainder on approved/issued POs, zero double-counting when billed.
4. **Three-Way Matching Engine:** Exact match, within-tolerance price variance, price mismatch, and over-billed detection.
5. **Supplier Quotation Comparison:** Price ranking, variance from lowest, and explicit distinction between missing fields (`null`) and zero.
6. **RBAC & API Guards:** All 20 `procurement.*` permissions registered and `400` validation guards enforced across `/api/procurement/*`.
