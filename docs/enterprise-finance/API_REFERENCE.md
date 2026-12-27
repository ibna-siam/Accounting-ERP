# Consolidated Phase 19 API Reference

| Endpoint | Method | Permission | Purpose |
|---|---|---|---|
| `/api/payroll` | `GET` / `POST` | `payroll.view` / `payroll.manage` / `payroll.approve` | Settings, components, compensation, runs, approval, GL finalize/pay/reverse |
| `/api/currencies` | `GET` / `POST` | `currency.view` / `currency.manage` | ISO currencies, FX rates, idempotent period-end FX revaluation |
| `/api/projects` | `GET` / `POST` | `projects.view` / `projects.manage` | Projects, tasks, timesheets, cost entries, job-costing profitability |
| `/api/recurring` | `GET` / `POST` | `automation.view` / `automation.manage` | Recurring schedules, idempotent run-once execution, automation rules |
| `/api/consolidation` | `GET` / `POST` | `consolidation.view` / `consolidation.manage` | Consolidation groups, members, intercompany, eliminations, consolidated statements |
| `/api/advanced-reports` | `GET` / `POST` | `compliance.view` / `compliance.manage` | Deterministic cash forecast, compliance checklists, retention policies |
| `/api/audit` | `GET` | `audit.view` | Read-only immutable audit log query |
