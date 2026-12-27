# Phase 13: Perpetual Moving Weighted Average Costing

**Source File:** `src/server/inventory/costing-engine.ts`

---

## 1. Perpetual Moving Average Formula

- **On Receipt (`computeWeightedAverageReceipt`):**
  - `receiptTotal = round4(receiptQty * receiptUnitCost)`
  - `newQty = existingQty + receiptQty`
  - `newValue = existingValue + receiptTotal`
  - `newAverageUnitCost = round8(newValue / newQty)`
- **On Issue (`computeWeightedAverageIssue`):**
  - Uses current moving average unit cost.
  - **Zero-Dust Full-Drain Rule:** When `issueQty === existingQty` (`newQty === 0`), `issueCost = existingValue` exactly, resetting `newValue = 0.0000` and `newAverageUnitCost = 0.00000000`.
- Periodic weighted average is intentionally deferred; perpetual moving average provides exact transaction-level COGS at posting time.
