# Phase 16: Return Inspection & Mixed Disposition

**Source Files:** `src/server/sales-returns/engine.ts`, `src/server/sales-returns/returns-service.ts`

- Supported conditions: `NEW_UNOPENED`, `OPENED_GOOD`, `DEFECTIVE`, `DAMAGED`.
- Supported dispositions: `RESTOCK`, `REPAIR`, `QUARANTINE`, `DAMAGED`, `WRITE_OFF`, `REJECT_RETURN`.
- Supports mixed dispositions on the same line (e.g. 5 received → 3 `RESTOCK`, 1 `QUARANTINE`, 1 `WRITE_OFF`), validated via `validateInspectionDispositionQty()` so inspected quantities never exceed physically received quantities.
- **Note on `RETURN_TO_SUPPLIER`:** Supplier returns continue to use Phase 13's `supplier_return` stock movement workflow linked to Supplier Credit Notes rather than conflating customer RMAs with vendor RMAs.
