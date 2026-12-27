# Contact Security, RBAC & Multi-Tenancy

- **RBAC Permissions ([permissions.ts](file:///d:/Project/Accounting%20ERP/src/server/rbac/permissions.ts)):** `contacts.view`, `contacts.create`, `contacts.update`, `contacts.archive`, `contacts.export`, `contacts.manage_roles`, `contacts.manage_addresses`, `contacts.manage_people`, `contacts.manage_tags`.
- **Tenant Enforcement:** Every API route (`/api/contacts`, `/api/contacts/[id]`, `/addresses`, `/people`, `/tags`, `/export`) enforces `requirePermission(key, { organizationId, companyId })` and scopes all queries/mutations by `companyId`.
- **Audit Integration:** Uses the existing `recordAuditEvent()` service (`contact.created`, `contact.updated`, `contact.archived`, `contact.reactivated`, `contact.roles_updated`, `contact.address_added`, `contact.address_deleted`, `contact.person_added`, `contact.person_deactivated`, `contact_tag.created`, `contact.tag_assigned`, `contact.tag_removed`).
