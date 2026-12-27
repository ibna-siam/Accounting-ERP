# Cash Management (Phase 9)

## Implementation
- **Service:** `getCashManagementSummary()` (`src/server/banking/accounts-service.ts`).
- **API:** `GET /api/cash-management` (`cash_management.view`).
- **UI:** `src/app/cash-management/page.tsx`.

## Position Metrics
- **Total Cash Book Balance:** Sum of live GL book balances across active `CASH` accounts.
- **Total Bank Book Balance:** Sum of live GL book balances across active bank accounts (`CHECKING`, `SAVINGS`, `CREDIT_CARD`, `OTHER`).
- **Total Cash & Bank Position:** Consolidated GL book position derived exclusively from posted ledger entries.
- Clearly distinguishes **GL Book Balance** from **Latest Statement Balance** so book balances are never misrepresented as live bank feeds.
