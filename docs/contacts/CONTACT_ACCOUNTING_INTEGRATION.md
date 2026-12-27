# Contact–Accounting Integration Boundaries

- **Account Validation:** `validateCompanyAccountReferences()` ensures any `defaultSalesAccountId` or `defaultExpenseAccountId` assigned to a contact belongs to the same `companyId` in `accounts`.
- **Ledger Isolation:** Contact operations **never** write to `journal_entries` or `journal_lines`, never bypass `AccountingPostingService`, and never fabricate A/R or A/P balances.
- **Phase 7+ Readiness:** Future Invoices, Credit Notes, Bills, and Payments will reference stable `contacts.id` UUIDs.
