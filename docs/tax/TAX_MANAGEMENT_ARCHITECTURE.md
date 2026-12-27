# Tax Management Architecture (Phase 17)

## 1. Architectural Purpose

Phase 17 establishes a centralized, company-scoped **Tax Management, VAT/GST & Withholding Tax** domain that unifies tax compliance across Sales & AR (Phase 7), Purchases & AP (Phase 8), Financial Reporting (Phase 10), Inventory (Phase 13), Procurement (Phase 14), Sales Orders (Phase 15), and Customer Returns & Refunds (Phase 16) while preserving the **General Ledger (`AccountingPostingService`)** as the sole authoritative financial ledger.

## 2. Core Principles

1. **No Second General Ledger:** `tax_transactions` is a tax compliance subledger and register synchronized strictly from posted authoritative documents. Every GL mutation (withholding deductions and approved tax adjustments) posts exclusively through `AccountingPostingService`.
2. **Historical Snapshot Integrity:** Existing `sales_tax_rates`, `purchase_tax_rates`, and line-level tax snapshots on historical invoices, credit notes, and supplier bills are preserved untouched. Rate updates apply prospectively via effective-dated `tax_codes`.
3. **Draft & Void Exclusion:** `DRAFT` and `VOID` invoices, credit notes, supplier bills, and supplier credits never enter the tax register or VAT/GST return totals.
4. **Jurisdiction-Neutral Design:** Configurable registration types (`VAT`, `GST`, `SALES_TAX`, `CONSUMPTION_TAX`, `WITHHOLDING`, `OTHER`) without hardcoding any single country's statutory tax code.
5. **100% Deterministic & AI-Free:** All tax calculations, return box aggregations, and GL reconciliations use exact `decimal.js` (`NUMERIC(19,4)`) arithmetic with zero LLM or predictive logic.

## 3. Domain Layers

- **Schema:** `src/lib/db/schema/tax.ts` (8 company-scoped tables; local migration `drizzle/migrations/0012_giant_shinobi_shaw.sql` bringing total public tables from 100 to 108).
- **Pure Engine:** `src/server/tax/engine.ts` (`isTaxEffectiveOnDate`, `calculateCentralizedTaxLine`, `calculateWithholdingTax`, `aggregateVatGstReturnBoxes`, period/return state machines).
- **Configuration & Withholding Service:** `src/server/tax/configuration-withholding-service.ts`.
- **Tax Register, Adjustments, Periods, Returns & Reconciliation Service:** `src/server/tax/register-returns-service.ts`.
- **REST APIs:** `src/app/api/tax/*` (6 RBAC-protected endpoints).
- **UI Workspaces:** `src/app/tax/*` (5 Phase 2-aligned workspaces).
