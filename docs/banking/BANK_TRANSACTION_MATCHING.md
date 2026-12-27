# Deterministic Bank Transaction Matching (Phase 9)

## Rule-Based Candidate Scoring (`src/server/banking/matching-engine.ts`)
`scoreMatchCandidates()` scores eligible unmatched posted GL `journal_lines` on the bank account's linked COA account using deterministic criteria (zero AI):
- **Hard Requirements:** Exact currency match, exact signed amount equality (`NUMERIC(19, 4)`), and date within configurable tolerance (default: $\pm 5$ days).
- **Deterministic Ranking:** Exact date (+25), proximity (+5..20), reference match (+20), and normalized description token overlap (+5..10), returning human-readable match reasons.

## Integrity Rules (`src/server/banking/matching-service.ts`)
- 1-to-1 matching enforced; prevents matching across companies, across unrelated bank accounts, or double-matching a GL line.
- Matching an existing receipt, payment, or transfer **never** creates a duplicate GL entry.
- Unmatching (`unmatchStatementTransaction`) is blocked once `reconciliationStatus = "RECONCILED"` until the reconciliation is formally reopened.
- **Limitation:** Split/grouped many-to-one bank matching is deferred to a future phase to preserve strict 1-to-1 audit clarity.
