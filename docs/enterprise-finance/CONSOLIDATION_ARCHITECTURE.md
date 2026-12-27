# Consolidation Architecture (Workstream E)

Organization-scoped `consolidation_groups` and `consolidation_group_members` aggregate posted General Ledger balances across subsidiaries in read-only mode without ever mutating subsidiary source ledgers. Unique index prevents duplicate subsidiary inclusion.
