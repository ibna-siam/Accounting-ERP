# Security & Tenant Audit Logging

- **Table:** `audit_logs` ([governance.ts](file:///d:/Project/Accounting%20ERP/src/lib/db/schema/governance.ts)).
- **Service:** `recordAuditEvent()` in [service.ts](file:///d:/Project/Accounting%20ERP/src/server/audit/service.ts).
- **Events Recorded:** `organization.created`, `company.created`, `tenant.switched`, `company_member.removed`, `invitation.sent`, `invitation.accepted`, `invitation.revoked`, `role.created`, `role.updated`, `role.deleted`, `role.assigned`.
- **Secret Redaction:** `sanitizeAuditMetadata()` recursively strips `password`, `passwordHash`, `token`, `tokenHash`, `secret`, `accessToken`, and `refreshToken`.
