# Financial Reporting Integration (Phase 11 → Phase 10)

Because every Fixed Asset capitalization, monthly depreciation run, and asset disposal posts exclusively through `AccountingPostingService` into the General Ledger, Phase 10 Financial Statements automatically reflect Fixed Assets without double-counting:
- **Balance Sheet (`computeBalanceSheet`):** Fixed Asset cost (`ASSET`, Non-Current) and contra-asset Accumulated Depreciation (`ASSET`, credit balance reducing Total Assets) produce exact Net Book Value while preserving `Assets = Liabilities + Equity`.
- **Profit & Loss (`computeProfitAndLoss`):** Monthly Depreciation Expense, Disposal Gains (`INCOME`), and Disposal Losses (`EXPENSE`) flow directly into Operating Profit and Net Profit.
- **Cash Flow Statement (`computeCashFlowIndirect`):** Cash asset acquisitions and disposal proceeds appear in Investing Activities; non-cash Depreciation Expense is automatically added back in Operating Activities.
