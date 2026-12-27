# Phase 13: Inventory API Reference

All endpoints require an authenticated session, verified organization/company membership, and explicit `inventory.*` RBAC permissions.

| Endpoint | Methods | Purpose |
| --- | --- | --- |
| `/api/inventory/items` | `GET`, `POST` | List catalog items with live on-hand totals; create `INVENTORY` / `NON_INVENTORY` / `SERVICE` items |
| `/api/inventory/items/[id]` | `GET`, `PATCH` | Item detail (balances + recent movements); update item (blocks valuation method change after movements) |
| `/api/inventory/master` | `GET`, `POST` | Retrieve settings, units, categories, warehouses; actions: `update_settings`, `create_unit`, `create_category`, `create_warehouse` |
| `/api/inventory/movements` | `GET`, `POST` | Query movement ledger; post `receipt`, `opening_balance`, `issue`, `adjustment_increase`, `adjustment_decrease`, `write_off`, `customer_return`, `supplier_return`, `reverse` |
| `/api/inventory/transfers` | `GET`, `POST` | List transfers; actions: `initiate`, `complete` |
| `/api/inventory/counts` | `GET`, `POST` | List/inspect stock counts; actions: `create`, `submit`, `approve`, `reject`, `post` |
| `/api/inventory/reports` | `GET` | `type=summary\|stock_on_hand\|valuation\|aging\|reorder\|reconciliation\|cogs` |
| `/api/inventory/export` | `GET` | Formula-safe CSV export (`type=stock_on_hand\|movements\|cogs`) |
