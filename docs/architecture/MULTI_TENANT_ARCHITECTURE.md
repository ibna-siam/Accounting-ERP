# Multi-Tenant Architecture

**Phase:** Phase 1  
**Date:** 2026-12-06  

---

## 1. Two-Level Tenant Hierarchy: Organization vs. Company

To support both single-entity SMBs and multi-entity accounting firms/groups cleanly:

- **Organization (`organizations`):** The top-level account, billing, and practice boundary. Holds `OrganizationMember`s, practice-wide staff, and SaaS subscription state.
- **Company (`companies`):** The legal accounting entity inside an Organization. Owns its own **Chart of Accounts**, **Base Currency**, **Fiscal Year**, **Lock Dates**, **Contacts**, **Transactions**, and **General Ledger**.
- **Analogy:** An SMB has 1 Organization → 1 Company. A holding group or accounting firm has 1 Organization → N Companies.

---

## 2. Membership, Roles & Permissions (RBAC)

```mermaid
erDiagram
    USER ||--o{ ORG_MEMBER : belongs_to
    ORGANIZATION ||--o{ ORG_MEMBER : has
    ORGANIZATION ||--o{ COMPANY : owns
    USER ||--o{ COMPANY_MEMBER : assigned_to
    COMPANY ||--o{ COMPANY_MEMBER : has
    ROLE ||--o{ COMPANY_MEMBER : grants
    ROLE ||--o{ ROLE_PERMISSION : contains
    PERMISSION ||--o{ ROLE_PERMISSION : mapped_to
```

### Organization-Level Access
- `ORG_OWNER`: Full control over organization billing, creating/deleting companies, and managing org members.
- `ORG_ADMIN`: Manage companies and user assignments; cannot transfer ownership.
- `ORG_MEMBER`: Can only access Companies explicitly granted via `CompanyMember`.

### Company-Level Access (Unlimited Users)
- **Preset Roles:** `COMPANY_ADMIN` (Adviser), `BOOKKEEPER` (Standard), `AR_CLERK` (Sales Only), `AP_CLERK` (Purchases Only), `READ_ONLY` (Reports Only).
- **Custom Roles:** Any Company Admin can create custom roles by selecting granular permissions (e.g., `invoice:create`, `invoice:approve`, `bill:pay`, `journal:post`, `period:soft_lock`, `report:view_financial`).
- **Org Admin Implicit/Explicit Access:** Org Owners/Admins can be granted automatic `COMPANY_ADMIN` access to companies in their org (configurable per org).

---

## 3. Data Isolation & Cross-Tenant Prevention

1. **Tenant-Scoped Schema:** Every company-owned table has a non-null `companyId` FK (`ON DELETE RESTRICT` for financial tables).
2. **Mandatory Context Injection:** Every domain service method accepts `ctx: TenantContext` (`{ userId, organizationId, companyId, permissions }`) constructed solely by server-side auth/RBAC middleware—never trusted from client request bodies.
3. **Composite Primary/Foreign Keys & Indexes:** All lookups filter by `eq(table.companyId, ctx.companyId)`. Cross-company foreign-key references (e.g., linking Company A's Contact to Company B's Invoice) are rejected at both service validation and composite FK/check boundaries.
4. **PostgreSQL Row-Level Security (RLS) — Open Decision:** Application-level `companyId` scoping is mandatory; adding PostgreSQL RLS policies (`SET LOCAL app.current_company_id = ...`) as defense-in-depth is tracked as an open decision for Phase 2 setup.
5. **Company Switching:** Switching active Company updates the server-validated active company cookie/session context, invalidates TanStack Query caches on the client, and re-fetches scoped data.
6. **Audit Logs:** Every `audit_logs` row records `organizationId`, `companyId`, `actorUserId`, `action`, `entityType`, `entityId`, `beforeState`, `afterState`, `ipAddress`, and `createdAt`.
