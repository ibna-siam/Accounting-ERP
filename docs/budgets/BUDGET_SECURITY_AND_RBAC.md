# Phase 12: Budgeting Security & RBAC

**Permission Catalog:** `src/server/rbac/permissions.ts`

---

## 1. Registered Permissions (17 Total)

| Permission Key | Purpose |
| --- | --- |
| `budgets.view` | View budgets, lines, settings, and override history |
| `budgets.create` | Create new draft budgets |
| `budgets.update` | Edit draft/rejected budget lines and run allocations |
| `budgets.delete` | Delete unsubmitted draft budgets (reserved) |
| `budgets.submit` | Submit draft budgets for approval |
| `budgets.approve` | Approve or reject submitted budgets |
| `budgets.publish` | Publish approved budgets as active baselines |
| `budgets.revise` | Create new revised versions from approved/published budgets |
| `budgets.archive` | Archive budgets |
| `budgets.import` | Import budget lines via CSV |
| `budgets.export` | Export budget lines and variance reports to CSV |
| `budgets.report.view` | View Budget-versus-Actual and comparison reports |
| `budgets.settings.manage` | Configure company budget policies, thresholds, and numbering |
| `budgets.control.override` | Override `BLOCKING` budget controls during bill posting with mandatory reason |
| `budgets.control.view` | View budget control status and override audit logs |
| `budgets.scenarios.manage` | Create and compare alternative budget scenarios |
| `budgets.audit.view` | Inspect budget lifecycle audit history |

---

## 2. System Role Mapping

- **Organization Owner / Organization Admin / Company Admin / Finance Manager:** Full budgeting permissions including `budgets.approve`, `budgets.publish`, `budgets.settings.manage`, and `budgets.control.override`.
- **Accountant:** Create, update, submit, revise, import, export, and view BvA reports (cannot self-approve when separation of duties is enabled; cannot override blocking controls).
- **Bookkeeper:** View budgets and BvA reports, create/update drafts.
- **Auditor / Viewer:** Read-only access (`budgets.view`, `budgets.report.view`, `budgets.control.view`, `budgets.audit.view`, `budgets.export`).

---

## 3. Tenant Isolation & Integrity Controls

- Every route handler validates `organizationId` and `companyId` through `requirePermission(...)`.
- Every service query scopes explicitly by `eq(table.companyId, companyId)`.
- Account IDs supplied in budget lines or allocations are verified against `accounts.companyId === companyId` and must be active, postable accounts.
- CSV exports sanitize leading `=`, `+`, `-`, `@` characters to prevent spreadsheet formula injection.
