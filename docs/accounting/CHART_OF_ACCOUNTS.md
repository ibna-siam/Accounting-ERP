# Chart of Accounts (COA)

- **Schema:** `accounts` ([accounting.ts](file:///d:/Project/Accounting%20ERP/src/lib/db/schema/accounting.ts)) with `UNIQUE (company_id, code)`.
- **Service:** [coa-service.ts](file:///d:/Project/Accounting%20ERP/src/server/accounting/coa-service.ts).
- **Classifications:** `ASSET`, `LIABILITY`, `EQUITY`, `INCOME`, `EXPENSE` with extensible subtypes and `normalBalance` (`DEBIT` / `CREDIT`).
- **Rules Enforced:** Unique company codes, circular hierarchy & self-parent prevention, same-category parent enforcement, non-postable parent protection, system-account protection, and archive prevention when journal lines exist.
