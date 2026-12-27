# Phase 14: Budget Commitment Integration

**Source Files:** `src/server/procurement/engine.ts`, `src/server/procurement/orders-receipts-service.ts`, `src/server/budgets/control-service.ts`

- **Commitment Recognition Policy:**
  - Purchase Requisitions, `DRAFT`, `SUBMITTED`, `REJECTED`, `CANCELLED`, and `CLOSED` POs carry `openCommitmentAmount = 0.0000`.
  - `APPROVED`, `ISSUED`, `PARTIALLY_RECEIVED`, and `RECEIVED` POs carry `openCommitmentAmount = max(0, totalAmount - billedValue)`.
- **Zero Double-Counting:** When a Supplier Bill is matched against a PO, `billedValue` increases and `openCommitmentAmount` decreases by the matched amount.
- **Expense vs Inventory Distinction:** At PO approval, `transitionPurchaseOrder()` invokes Phase 12's `evaluateBudgetControlForLines()` strictly on PO lines mapped to `EXPENSE`-category COA accounts — never misclassifying `ASSET` (inventory) PO lines as immediate expenses.
