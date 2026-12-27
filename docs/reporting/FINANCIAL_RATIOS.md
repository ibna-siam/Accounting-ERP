# Deterministic Financial Ratios (Phase 10)

Implemented in `computeFinancialRatios()` (`src/server/reporting/calculations.ts`) using exact `decimal.js` arithmetic. Each ratio returns its formula, unit (`%` or `x`), and `available: false` (`value: null`) when the denominator is zero or missing:

1. **Gross Profit Margin (`%`):** `(Gross Profit / Total Revenue) × 100`
2. **Net Profit Margin (`%`):** `(Net Profit / Total Revenue) × 100`
3. **Current Ratio (`x`):** `Total Current Assets / Total Current Liabilities`
4. **Quick Ratio (`x`):** `(Current Assets − Inventory) / Current Liabilities`
5. **Debt-to-Equity Ratio (`x`):** `Total Liabilities / Total Equity`
6. **Return on Assets (`%`):** `(Net Profit / Total Assets) × 100`
