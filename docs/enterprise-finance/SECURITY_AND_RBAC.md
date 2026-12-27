# Consolidated Phase 19 Security & RBAC

13 new permissions registered in `src/server/rbac/permissions.ts`:
- `payroll.view`, `payroll.manage`, `payroll.approve`
- `currency.view`, `currency.manage`
- `projects.view`, `projects.manage`
- `automation.view`, `automation.manage`
- `consolidation.view`, `consolidation.manage`
- `compliance.view`, `compliance.manage`

Enforces organization/company isolation, separation of duties on payroll and intercompany approvals, idempotency keys on financial mutations, and zero direct GL writes outside `AccountingPostingService`.
