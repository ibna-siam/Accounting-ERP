# AR & AP Operational Reporting (Phase 10)

## Integration
Rather than duplicating subledger logic, Phase 10 reporting integrates directly with the authoritative Phase 7 AR and Phase 8 AP services:
- **AR Subledger (`getAccountsReceivableSummary`):** Open invoices less posted credit notes and active Phase 8 payment allocations, aging buckets (`Current`, `1–30`, `31–60`, `61–90`, `90+`), and AR GL control-account reconciliation.
- **AP Subledger (`getAccountsPayableSummary`):** Open supplier bills less posted supplier credit notes and active Phase 8 payment allocations, aging buckets, and AP GL control-account reconciliation.
- Both reconciliation summaries are surfaced in `GET /api/reports/management` and linked from `/reports`.
