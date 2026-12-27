# Bank Transfer Workflow (Phase 9)

## Implementation
- **Table:** `bank_transfers` (`src/lib/db/schema/banking.ts`).
- **Service:** `src/server/banking/transfers-service.ts` (`listBankTransfers`, `createBankTransfer`, `reverseBankTransfer`).
- **API:** `GET/POST /api/banking/transfers`.
- **UI:** `src/app/banking/transfers/page.tsx`.

## Accounting Entry (via `AccountingPostingService`)
- **Debit:** Destination Bank/Cash Account (`destination.linkedAccountId`)
- **Credit:** Source Bank/Cash Account (`source.linkedAccountId`)

## Rules & Limitations
- Source and destination must be distinct active accounts in the same company with identical currency (`source.currencyCode === dest.currencyCode`).
- Cross-currency transfers with FX gain/loss are explicitly restricted in Phase 9.
- Idempotent posting via `bank_transfers_company_idempotency_idx` and controlled reversal via `AccountingPostingService.reverseJournal()`.
