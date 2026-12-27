# Accounting Security & Audit

- **Tenant & Permission Enforcement:** Every endpoint enforces `requirePermission(key, { organizationId, companyId })` via [guards.ts](file:///d:/Project/Accounting%20ERP/src/server/auth/guards.ts).
- **Cross-Company Prevention:** `validateAccountsEligible()` verifies every `accountId` in `journal_lines` belongs to the journal's `companyId`.
- **Audit Events:** `account.created`, `account.updated`, `account.archived`, `journal_entry.draft_created`, `journal_entry.draft_updated`, `journal_entry.draft_deleted`, `journal_entry.posted`, `journal_entry.reversed`, `accounting_lock_dates.updated`, `accounting_periods.generated`, `accounting_period.closed`, `accounting_period.reopened`.
