# Phase 16: Refund Management

**Source File:** `src/server/sales-returns/financials-service.ts`

- **Lifecycle:** `PENDING_APPROVAL → APPROVED / REJECTED → PROCESSED → REVERSED`.
- **Eligibility Limit:** Refund requests are validated against `customer_returns.refundable_balance` (the portion of an issued Credit Note exceeding the unpaid invoice balance), preventing over-refunding or refunding unpaid invoices.
- **Separation of Duties:** The user requesting a refund cannot approve their own refund.
- **GL Disbursement (`processCustomerRefund`):** For `BANK_TRANSFER`, `CASH`, and `CARD_REVERSAL`, posts `Dr Accounts Receivable / Cr Cash-Bank Account` exclusively through `AccountingPostingService.postJournal()`. For `ACCOUNT_CREDIT`, settles as customer credit without bank outflow.
- **Reversal (`reverseCustomerRefund`):** Calls `AccountingPostingService.reverseJournal()`, prevents double-reversal, and restores `refundable_balance` atomically.
