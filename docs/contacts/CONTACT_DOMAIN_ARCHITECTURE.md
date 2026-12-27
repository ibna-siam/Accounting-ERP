# Contact Domain Architecture

- **Unified Counterparty Model:** One `contacts` record per business or individual within a `companyId`, avoiding duplicate records when a counterparty acts as both Customer and Supplier.
- **Multi-Role Design:** Independent `contact_roles` (`CUSTOMER`, `SUPPLIER`, `OTHER`) attached via `UNIQUE (contact_id, role)`.
- **Sub-Resources:** Multiple `contact_addresses` (with single default billing/shipping flags), multiple `contact_people` (with `isPrimary` and `isActive`), company-scoped `contact_tags` + `contact_tag_assignments`, and validated `customFields` JSONB.
- **Service Layer:** [service.ts](file:///d:/Project/Accounting%20ERP/src/server/contacts/service.ts) and [normalization.ts](file:///d:/Project/Accounting%20ERP/src/server/contacts/normalization.ts).
