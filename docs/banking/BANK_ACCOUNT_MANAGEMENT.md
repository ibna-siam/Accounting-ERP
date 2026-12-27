# Bank Account Management (Phase 9)

## Implementation
- **Table:** `bank_accounts` (`src/lib/db/schema/banking.ts`).
- **Service:** `src/server/banking/accounts-service.ts` (`listBankAccounts`, `getBankAccountDetail`, `createBankAccount`, `archiveBankAccount`, `computeLedgerBookBalance`).
- **API:** `GET/POST /api/banking/accounts`, `GET/POST /api/banking/accounts/[id]`.
- **UI:** `src/app/banking/accounts/page.tsx`.

## Validation & Masking
- Linked Chart of Accounts entry must belong to the active company, be `ACTIVE`, `isPostable = true`, `category = "ASSET"`, and not an `AR_CONTROL`/`AP_CONTROL` system account.
- Account numbers and routing numbers are masked via `maskAccountNumber()` (`********9941`, storing only `accountNumberMasked` and `accountNumberLast4`) so complete numbers are never exposed in API responses or logs.
- Deactivating a bank account with `UNRECONCILED` statement transactions is blocked (`ConflictError`).
