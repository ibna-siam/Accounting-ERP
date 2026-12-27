# Tax Management RBAC & Security

## 1. Registered Permissions (13 `tax.*` Keys)

Registered in `src/server/rbac/permissions.ts`:

1. `tax.view` — View tax configurations, register, periods, and returns (`OWNER`, `ADMIN`, `ACCOUNTANT`, `BOOKKEEPER`, `VIEWER`).
2. `tax.registrations.manage` — Create/manage tax jurisdictions & registrations (`OWNER`, `ADMIN`, `ACCOUNTANT`).
3. `tax.codes.manage` — Create/manage centralized tax codes (`OWNER`, `ADMIN`, `ACCOUNTANT`).
4. `tax.withholding.manage` — Manage WHT codes and record WHT postings (`OWNER`, `ADMIN`, `ACCOUNTANT`, `BOOKKEEPER`).
5. `tax.adjustments.create` — Submit controlled tax adjustments (`OWNER`, `ADMIN`, `ACCOUNTANT`, `BOOKKEEPER`).
6. `tax.adjustments.approve` — Approve & post tax adjustments (`OWNER`, `ADMIN`, `ACCOUNTANT`).
7. `tax.periods.manage` — Open/manage tax reporting periods (`OWNER`, `ADMIN`, `ACCOUNTANT`).
8. `tax.periods.reopen` — Elevated reopening of finalized tax periods (`OWNER`, `ADMIN`).
9. `tax.returns.prepare` — Prepare & submit VAT/GST return drafts (`OWNER`, `ADMIN`, `ACCOUNTANT`, `BOOKKEEPER`).
10. `tax.returns.approve` — Approve & finalize VAT/GST returns (`OWNER`, `ADMIN`, `ACCOUNTANT`).
11. `tax.reconciliation.view` — View Tax-to-GL reconciliation (`OWNER`, `ADMIN`, `ACCOUNTANT`, `VIEWER`).
12. `tax.reports.view` — View tax compliance summaries (`OWNER`, `ADMIN`, `ACCOUNTANT`, `BOOKKEEPER`, `VIEWER`).
13. `tax.export` — Export VAT/GST PDFs and CSV tax registers (`OWNER`, `ADMIN`, `ACCOUNTANT`).

## 2. Security Controls

- **Sensitive Tax ID Masking:** `maskTaxId()` redacts leading characters of `tax_id_number` on API reads (`*******6789`).
- **Separation of Duties:** Enforced on both `approveAndPostTaxAdjustment` and `transitionVatGstReturn(..., "approve")`.
- **CSV Formula-Injection Protection:** `sanitizeCsvCell()` neutralizes leading `=`, `+`, `-`, `@` payloads.
- **Company-Scoped Isolation:** Every query, FK check, and GL account validation enforces `companyId` ownership.
