# Company Management

- **Schema ([tenancy.ts](file:///d:/Project/Accounting%20ERP/src/lib/db/schema/tenancy.ts)):** `companies` (`organizationId`, `legalName`, `displayName`, `registrationNumber`, `taxId`, `baseCurrency`, `fiscalYearStartMonth`, `timezone`, `preferences`, `isActive`) and `company_members`.
- **Creation ([service.ts](file:///d:/Project/Accounting%20ERP/src/server/tenancy/service.ts)):** `createCompany()` requires `company.create` permission in the parent organization, grants explicit `company_members` + `company_admin` role to the creator, and records `company.created`.
- **Switching:** `switchActiveTenant()` validates both active `organization_members` and explicit `company_members` before updating `session.activeOrganizationId` / `activeCompanyId`.
