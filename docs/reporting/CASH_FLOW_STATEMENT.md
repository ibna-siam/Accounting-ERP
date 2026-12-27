# Cash Flow Statement (Phase 10)

## Methodology: Indirect Method
Implemented in `computeCashFlowIndirect()` (`src/server/reporting/calculations.ts`), exposed via `GET /api/reports/cash-flow` and `/reports/cash-flow`.

### Sections
1. **Operating Activities:** Period Net Profit + Non-Cash Adjustments (Depreciation/Amortization) + Working Capital Changes (Operating Assets/Liabilities excluding Cash & Bank).
2. **Investing Activities:** Period movements in Fixed Assets and `cashFlowCategory = "INVESTING"` accounts.
3. **Financing Activities:** Period movements in Equity, Long-Term Liabilities, and `cashFlowCategory = "FINANCING"` accounts.

### Integrity & Limitations
- **Internal Bank Transfers:** Automatically cancel to `0.0000` net change because all Cash & Bank accounts are aggregated into Cash & Cash Equivalents.
- **GL Reconciliation:** Compares `closingCashCalculated` against `closingCashGeneralLedger` and exposes `reconciliationVariance` and `isReconciled`.
- **Limitation:** Direct-method line-item tagging and multi-currency FX translation adjustments are deferred to future phases.
