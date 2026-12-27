# Credit Notes (Phase 7)

## Implementation
- **Tables:** `credit_notes`, `credit_note_lines`.
- **Service:** `src/server/sales/credit-notes-service.ts` (`listCreditNotes`, `createCreditNoteDraft`, `issueCreditNote`).
- **API:** `GET/POST /api/sales/credit-notes` (`credit_notes.view`, `credit_notes.create`, `credit_notes.issue`).
- **UI:** `src/app/sales/credit-notes/page.tsx`.

## Accounting & Integrity Rules
- Credit notes can only reference `ISSUED` or `PARTIALLY_PAID` invoices belonging to the same company.
- Over-crediting is strictly prevented: `creditNote.total <= originalInvoice.outstandingBalance` is verified both at draft creation and at issuance.
- Issuing a credit note allocates an atomic sequential `creditNoteNumber` (`CN-0001`), posts a mirror journal entry via `AccountingPostingService.postJournal()` (Debit Income + Debit Tax Payable, Credit AR Control Account), and atomically updates `invoices.creditApplied` and `invoices.outstandingBalance`.
