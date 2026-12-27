# Report Export & Financial Documents (Phase 10)

## Implementation (`src/server/reporting/export-service.ts`, `GET /api/reports/export`)
Supports all four core financial statements (`trial-balance`, `profit-and-loss`, `balance-sheet`, `cash-flow`) in two formats:
- **CSV (`format=csv`, requires `reports.csv.export`):** RFC-4180 compliant escaping (`escapeCsvValue`) with fixed 4-decimal unformatted numbers to avoid locale corruption.
- **PDF (`format=pdf`, requires `reports.pdf.export`):** Pure-TS `pdf-lib` A4 statements displaying company name, report title, reporting period/as-of date, currency, basis (`Posted General Ledger`), sections, bold totals, and generation timestamp.
