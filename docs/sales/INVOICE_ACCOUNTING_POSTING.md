# Invoice Accounting Posting (Phase 7)

## Single Authoritative Posting Path
Every invoice issuance, void/reversal, and credit note posting routes **exclusively** through `AccountingPostingService` (`src/server/accounting/posting-service.ts`). No Sales service writes directly to `journal_entries` or `journal_lines`.

## Standard Invoice Posting
Built by `buildInvoiceJournalLines()` (`src/server/sales/calculations.ts`):
- **Debit:** Company's configured AR Control Account (`sales_settings.defaultArAccountId`) for the Gross Invoice Total.
- **Credit:** Each line's validated Income Account (`invoice_lines.incomeAccountId`) for the Net Line Subtotal.
- **Credit (if taxable):** Configured Tax Payable Account (`sales_tax_rates.taxAccountId` or `sales_settings.defaultTaxPayableAccountId`) for the Line Tax Amount.

All lines are validated for exact balance ($\sum \text{Debits} = \sum \text{Credits}$) and posted with idempotency keys (`invoice-issue-<id>`), respecting Phase 5 accounting period and two-tier lock-date rules.

## Voiding & Reversal
Voiding an issued invoice invokes `AccountingPostingService.reverseJournal()` using the invoice's `journalEntryId`, a mandatory `reason`, `reversalDate`, and idempotency key (`invoice-void-<id>`). The original posted journal entry remains immutable.
