# Customer Management

- **Workspace Route:** `/sales/customers` ([page.tsx](file:///d:/Project/Accounting%20ERP/src/app/sales/customers/page.tsx)) powered by [contacts-workspace.tsx](file:///d:/Project/Accounting%20ERP/src/components/contacts/contacts-workspace.tsx) pre-filtered to `role=CUSTOMER`.
- **Capabilities:** Create/edit/archive/reactivate customers, manage billing/shipping addresses, associated people, tags, internal notes, CSV export, and prepare future A/R fields (`paymentTermsDays`, `creditLimit`, `defaultSalesAccountId`, `taxTreatment`, `defaultCurrency`).
- **Phase 6 Boundary:** No invoices, credit notes, customer receipts, or A/R balances are implemented in Phase 6.
