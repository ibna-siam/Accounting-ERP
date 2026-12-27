# FX Accounting Rules

All math uses exact `decimal.js` (`NUMERIC(19,4)` money, `NUMERIC(20,8)` FX rates):
- **Realized FX Gain/Loss (`calculateRealizedFxGainLoss`):** Receivable gain = `settled - booked`; Payable gain = `booked - settled`.
- **Unrealized FX Revaluation (`runFxRevaluation`):** Revalues foreign monetary balances at closing rate, posts balanced adjustment via `AccountingPostingService`, and blocks duplicate keys (`periodEndDate:accountId:currency`).
