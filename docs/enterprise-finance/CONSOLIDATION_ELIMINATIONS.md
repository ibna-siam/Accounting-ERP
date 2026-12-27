# Consolidation Eliminations

`consolidation_eliminations` records separate, auditable period eliminations (`IC_AR_AP`, `IC_REVENUE_EXPENSE`, `TRANSLATION_RESERVE`). `aggregateConsolidatedCategoryTotals()` translates Balance Sheet categories at closing rates and Income Statement categories at average rates, deducts eliminations, and reports `translationReserve`.
