# Supplier Credit Notes (Phase 8)

## Implementation
- **Tables:** `supplier_credit_notes`, `supplier_credit_note_lines`.
- **Service:** `src/server/purchases/credit-notes-service.ts` (`listSupplierCreditNotes`, `createSupplierCreditNoteDraft`, `issueSupplierCreditNote`).
- **API:** `GET/POST /api/purchases/credit-notes` (`supplier_credit_notes.view`, `supplier_credit_notes.create`, `supplier_credit_notes.issue`).
- **UI:** `src/app/purchases/credit-notes/page.tsx`.

## Rules
- Can only be created against `ISSUED` or `PARTIALLY_PAID` bills in the same company.
- Over-crediting beyond `originalBill.outstandingBalance` is blocked at both draft creation and issuance.
- Issuance posts a mirror GL entry via `AccountingPostingService.postJournal()` (Debit AP Control Account, Credit Expense/Asset + Credit Input Tax) and updates the bill's `creditApplied`, `outstandingBalance`, and derived `status`.
