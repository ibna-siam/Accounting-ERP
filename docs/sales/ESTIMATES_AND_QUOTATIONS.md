# Estimates & Quotations (Phase 7)

## Lifecycle
`DRAFT` -> `SENT` -> `ACCEPTED` | `DECLINED` | `EXPIRED` -> `CONVERTED`

Enforced server-side by `assertValidEstimateTransition()` in `src/server/sales/calculations.ts`.

## Implementation
- **Tables:** `estimates`, `estimate_lines`.
- **Service:** `src/server/sales/estimates-service.ts` (`listEstimates`, `getEstimateDetail`, `createEstimate`, `transitionEstimateStatus`, `convertEstimateToInvoice`).
- **API:** `GET/POST /api/sales/estimates`, `GET/POST /api/sales/estimates/[id]`.
- **UI:** `src/app/sales/estimates/page.tsx`.

## Business Rules
- Estimates **never** create General Ledger postings.
- `expiryDate` cannot precede `issueDate`.
- Only `ACCEPTED` estimates may be converted into a draft invoice.
- Duplicate conversion is blocked via `convertedInvoiceId` and `status === "CONVERTED"`.
- Conversion preserves the original estimate and links `invoices.estimateId` back to `estimates.id`.
