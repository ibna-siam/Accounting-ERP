# Accounts Payable Architecture (Phase 8)

## Overview
The AP workspace (`src/server/purchases/ap-service.ts`, `GET /api/accounts-payable`, `src/app/accounts-payable/page.tsx`) provides real-time visibility into company payables derived strictly from posted supplier bills, supplier credit notes, and active payment allocations.

## Metrics & Views
- Total outstanding payable and overdue payable.
- Partially paid and fully paid bill counts.
- Supplier-level payable summaries.
- Open bills list with due dates, aging bucket classification, and links to bill detail pages.
- Real-time GL AP control-account reconciliation.
