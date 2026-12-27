# Contact Search, Filtering & Duplicate Detection

- **Server-Side Discovery (`listContacts`):** Search across `displayName`, `legalName`, `primaryEmail`, `primaryPhone` (raw & normalized), and `taxId` (raw & normalized); filter by `role` (`CUSTOMER`, `SUPPLIER`, `BOTH`, `OTHER`), `status` (`ACTIVE`, `ARCHIVED`, `ALL`), `contactType` (`INDIVIDUAL`, `BUSINESS`), and `tagId`; sort by `displayName` or `createdAt`; server-side pagination (`page`, `pageSize <= 100`).
- **Identifier Normalization ([normalization.ts](file:///d:/Project/Accounting%20ERP/src/server/contacts/normalization.ts)):** Lowercase trimmed email, digit-only phone (preserving leading `+`), uppercase alphanumeric tax/registration IDs.
- **Non-Blocking Duplicate Warnings (`findPotentialDuplicates`):** Flags matching email, phone, tax ID, registration number, or display/legal name during creation without silently merging or overwriting records.
