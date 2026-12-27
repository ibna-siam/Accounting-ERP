# Accounting API Endpoints

All endpoints require authentication (`401`), company membership, and RBAC permission (`403`):
- `GET / POST / PATCH /api/accounting/accounts` (`accounts.view`, `accounts.create`, `accounts.update`, `accounts.archive`)
- `GET / POST /api/accounting/journals` (`journal_entries.view`, `journal_entries.create`, `journal_entries.post`)
- `POST /api/accounting/journals/[id]/post` (`journal_entries.post`)
- `POST /api/accounting/journals/[id]/reverse` (`journal_entries.reverse`)
- `GET /api/accounting/ledger` (`general_ledger.view`)
- `GET / POST /api/accounting/periods` (`accounting_periods.view`, `accounting_periods.manage`, `accounting_periods.close`, `accounting_periods.reopen`)
