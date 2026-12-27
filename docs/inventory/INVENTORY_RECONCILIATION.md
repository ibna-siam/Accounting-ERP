# Phase 13: Inventory-to-GL Reconciliation

**Source File:** `src/server/inventory/reporting-service.ts` (`getInventoryGlReconciliation`)

---

## 1. Reconciliation Formula

- **Subledger Valuation:** `SUM(inventory_stock_balances.total_value)` across all company warehouses.
- **Posted GL Inventory Balance:** `SUM(journal_lines.debit_amount) - SUM(journal_lines.credit_amount)` across all mapped Inventory Asset accounts (`inventory_settings.default_inventory_asset_account_id` + all `inventory_items.inventory_asset_account_id`) for `journal_entries.status IN ('POSTED', 'REVERSED')`.
- **Difference:** `Subledger Valuation - Posted GL Inventory Balance`.
- **Reconciled Status:** `true` when `|difference| <= 0.01`, with per-account GL breakdown exposed in the UI and API.
