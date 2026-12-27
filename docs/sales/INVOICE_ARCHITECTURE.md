# Invoice Architecture (Phase 7)

## Lifecycle & Immutability
`DRAFT` -> `APPROVED` (optional) -> `ISSUED` -> `VOID` (via GL reversal)
- `PARTIALLY_PAID` and `PAID` are intentionally blocked from manual transition in Phase 7 until Phase 8 payment allocation is implemented.
- Overdue status is calculated dynamically from `dueDate` and `outstandingBalance` in AR reporting rather than manually toggled.
- Issued invoices freeze `customerSnapshot`, `billingAddressSnapshot`, `shippingAddressSnapshot`, line totals, and `journalEntryId`.

## Implementation
- **Tables:** `invoices`, `invoice_lines`.
- **Service:** `src/server/sales/invoices-service.ts` (`listInvoices`, `getInvoiceDetail`, `createInvoiceDraft`, `issueInvoice`, `voidOrCancelInvoice`, `markInvoiceSent`).
- **API:** `GET/POST /api/sales/invoices`, `GET/POST /api/sales/invoices/[id]`.
- **UI:** `src/app/sales/invoices/page.tsx`, `src/app/sales/invoices/[id]/page.tsx`.

## Honest Delivery Boundary
`markInvoiceSent` supports `MANUAL` marking (`MANUAL_SENT`) and `EMAIL` dispatch via `src/lib/email`. When no SMTP/email provider is configured, delivery status explicitly records `EMAIL_UNCONFIGURED` instead of pretending an email was delivered.
