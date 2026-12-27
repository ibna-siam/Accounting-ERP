# Bank Reconciliation Architecture (Phase 9)

## Implementation
- **Table:** `bank_reconciliations`.
- **Service:** `src/server/banking/reconciliation-service.ts` (`listReconciliations`, `createReconciliationSession`, `getReconciliationWorkspace`, `completeReconciliation`, `reopenReconciliation`).
- **API:** `GET/POST /api/banking/reconciliations`, `GET /api/banking/reconciliations/[id]`, `POST /api/banking/reconciliations/[id]/complete`.
- **UI:** `src/app/banking/reconciliation/page.tsx`, `src/app/banking/reconciliation/[id]/page.tsx`.

## Lifecycle & Immutability
- Statuses: `IN_PROGRESS` → `RECONCILED` → `REOPENED` (elevated permission).
- Completion strictly requires `reconciliationDifference === "0.0000"` AND `unmatchedStatementCount === 0`.
- Completing marks matched statement rows `RECONCILED` and locks them from unmatching.
- Reopening requires `bank_reconciliation.reopen`, a mandatory reason, and emits a `bank_reconciliation.reopened` audit event.
