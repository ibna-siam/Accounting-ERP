# RBAC Architecture

- **Schema ([rbac.ts](file:///d:/Project/Accounting%20ERP/src/lib/db/schema/rbac.ts)):** `roles` (system `isSystem = true` + org-scoped custom roles), `permissions`, `role_permissions`, `user_role_assignments`.
- **System Role Templates:** `Organization Owner`, `Organization Administrator`, `Company Administrator`, `Accountant`, `Finance Manager`, `Bookkeeper`, `Auditor`, `Viewer`.
- **Protections ([service.ts](file:///d:/Project/Accounting%20ERP/src/server/rbac/service.ts)):** System roles cannot be modified or deleted; `assertNoPrivilegeEscalation()` blocks actors from creating or assigning permissions they do not hold.
