# Expense Management Architecture (Phase 18)

## 1. Architectural Purpose

Phase 18 delivers a company-scoped **Expense Management, Employee Reimbursements & Advance Management** module covering the full employee business-expense lifecycle:

`Employee → Expense Claim → Submission → Approval → Verification → Accounting Posting → Reimbursement → Reconciliation`

And the employee cash advance lifecycle:

`Request → Approval → Disbursement (Asset) → Settlement (Posted Claim or Cash Return) → Reconciliation`

## 2. Reused Foundations (Zero Duplicate Engines)

- **Identity & RBAC (Phase 4):** Better Auth users, organization/company guards, and 21 granular `expenses.*` permissions (`src/server/rbac/permissions.ts`).
- **General Ledger (Phase 5):** Exclusively `AccountingPostingService` (`src/server/accounting/posting-service.ts`). Zero direct writes to `journal_entries` or `journal_lines`.
- **Contacts (Phase 6):** Optional `contact_id` reference on `employee_expense_profiles`.
- **Storage (Phase 3):** Private Neon Object Storage buckets via `buildTenantObjectKey`, `createPresignedUploadUrl`, and `createPresignedDownloadUrl`.
- **Budget Controls (Phase 12):** Reuses `evaluateBudgetControlForLines` and `recordBudgetOverride` (`sourceType: "EXPENSE_CLAIM"`).
- **Tax Management (Phase 17):** Reuses `calculateCentralizedTaxLine`, `isTaxEffectiveOnDate`, and `syncPostedTaxRegister` (`EXPENSE_CLAIM_LINE`).
- **AI Exclusion:** 100% deterministic `decimal.js` arithmetic — zero LLMs, OCR, or AI features.

## 3. Domain Layers

- **Schema:** [expenses.ts](file:///d:/Project/Accounting%20ERP/src/lib/db/schema/expenses.ts) (12 tables; local additive migration [0013_odd_vengeance.sql](file:///d:/Project/Accounting%20ERP/drizzle/migrations/0013_odd_vengeance.sql), **120 tables total**).
- **Pure Calculation & State Engine:** [engine.ts](file:///d:/Project/Accounting%20ERP/src/server/expenses/engine.ts).
- **Scoped Access Helper:** [access.ts](file:///d:/Project/Accounting%20ERP/src/server/expenses/access.ts).
- **Profiles, Categories, Policies & Receipts Service:** [master-storage-service.ts](file:///d:/Project/Accounting%20ERP/src/server/expenses/master-storage-service.ts).
- **Claims, Approvals, Budget/Tax & GL Posting Service:** [claims-service.ts](file:///d:/Project/Accounting%20ERP/src/server/expenses/claims-service.ts).
- **Advances, Settlements, Reimbursements & Reporting Service:** [advances-reimbursements-service.ts](file:///d:/Project/Accounting%20ERP/src/server/expenses/advances-reimbursements-service.ts).
- **REST APIs:** 7 routes under `src/app/api/expenses/*`.
- **UI Workspaces:** 11 routes under `src/app/expenses/*`.
