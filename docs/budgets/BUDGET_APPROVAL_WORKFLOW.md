# Phase 12: Budget Approval & Versioning Workflow

**Source Files:** `src/server/budgets/calculations.ts`, `src/server/budgets/service.ts`

---

## 1. Lifecycle State Machine

```
DRAFT ──► SUBMITTED ──► APPROVED ──► PUBLISHED ──► ARCHIVED
  ▲           │            │
  │           ▼            ▼
  └─────── REJECTED ◄──────┘
```

### Allowed Transitions (`ALLOWED_BUDGET_TRANSITIONS`)
| From Status | Allowed Target Statuses | Required Permission |
| --- | --- | --- |
| `DRAFT` | `SUBMITTED`, `ARCHIVED` | `budgets.submit` / `budgets.archive` |
| `SUBMITTED` | `APPROVED`, `REJECTED` | `budgets.approve` |
| `REJECTED` | `DRAFT`, `ARCHIVED` | `budgets.update` / `budgets.archive` |
| `APPROVED` | `PUBLISHED`, `REJECTED`, `ARCHIVED` | `budgets.publish` / `budgets.approve` / `budgets.archive` |
| `PUBLISHED` | `ARCHIVED` | `budgets.archive` |
| `ARCHIVED` | *(terminal — no transitions)* | — |

---

## 2. Governance & Integrity Controls

1. **Immutability After Submission/Publication:**
   - Line edits (`upsertBudgetLines`), allocations (`allocateBudgetAnnualAmount`), and CSV imports (`importBudgetLinesCsv`) are strictly permitted only when `status === 'DRAFT'` or `status === 'REJECTED'`.
   - Published budgets can never be silently edited.
2. **Submission Validation:**
   - A budget cannot be submitted if it has zero budget lines (`ValidationError`).
3. **Separation of Duties:**
   - When `budget_settings.enforce_separation_of_duties` is `true` (default), the user approving a budget (`approved_by`) **cannot** be the same user who submitted it (`submitted_by`) or created it (`created_by`).
4. **Controlled Revisions (`reviseBudget`):**
   - Creating a revision from an `APPROVED` or `PUBLISHED` budget clones the header and all `budget_lines` into a new `DRAFT` record with `version_number = previous + 1`, `scenario = 'REVISED'`, `previous_version_id = original.id`, and a mandatory `revision_reason`.
   - The original baseline budget remains intact for version comparison and audit.
5. **Audit Trail:**
   - Every lifecycle transition (`submit`, `approve`, `reject`, `publish`, `archive`) and revision emits a structured `audit_logs` record with actor, timestamp, entity ID, and transition details.
