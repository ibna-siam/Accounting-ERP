# Localization & Bangladesh Readiness Audit

Added [src/lib/localization/index.ts](file:///d:/Project/Accounting%20ERP/src/lib/localization/index.ts) providing jurisdiction-neutral regional presets:
- `en-US` (USD, `America/New_York`, `MM/DD/YYYY`)
- `en-GB` (GBP, `Europe/London`, `DD/MM/YYYY`)
- `bn-BD` (Bangladesh `BDT`, `৳`, `Asia/Dhaka`, `DD/MM/YYYY`)

Supports `formatRegionalDate()` and `formatRegionalMoney()` without hardcoding Bangladesh statutory rules globally. Multi-currency and tax jurisdictions remain fully configurable.
