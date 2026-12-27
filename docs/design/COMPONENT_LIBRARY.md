# Reusable Component Library

All shared components live under `src/components/` and consume CSS design tokens directly.

- **UI Primitives (`src/components/ui/`):**
  - [button.tsx](file:///d:/Project/Accounting%20ERP/src/components/ui/button.tsx): `Button` (`primary`, `secondary`, `outline`, `ghost`, `danger`; `sm`, `md`, `lg`; loading spinner).
  - [card.tsx](file:///d:/Project/Accounting%20ERP/src/components/ui/card.tsx): `Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardContent`, `CardFooter`.
  - [badge.tsx](file:///d:/Project/Accounting%20ERP/src/components/ui/badge.tsx): `StatusBadge` (`posted`, `paid`, `reconciled`, `awaiting_approval`, `draft`, `overdue`, `voided`, `illustrative`).
  - [form-controls.tsx](file:///d:/Project/Accounting%20ERP/src/components/ui/form-controls.tsx): `TextInput`, `NumberInput`, `DateInput`, `CurrencyInput`, `Select`, `Combobox`, `Textarea`, `Checkbox`, `RadioGroup`, `FormSection`.
  - [data-table.tsx](file:///d:/Project/Accounting%20ERP/src/components/ui/data-table.tsx): `DataTable` (sorting, search, row selection, pagination, right-aligned tabular numbers, empty/loading states).
  - [dialog.tsx](file:///d:/Project/Accounting%20ERP/src/components/ui/dialog.tsx): `ConfirmDialog` (native `<dialog>` + `showModal()`), `Tooltip`.
  - [toast.tsx](file:///d:/Project/Accounting%20ERP/src/components/ui/toast.tsx): `ToastViewport` (`aria-live="polite"`).
  - [states.tsx](file:///d:/Project/Accounting%20ERP/src/components/ui/states.tsx): `EmptyState`, `LoadingSkeleton`, `ErrorState`, `SuccessState`, `Pagination`, `FilterToolbar`.
- **Financial Components (`src/components/financial/`):**
  - [money-display.tsx](file:///d:/Project/Accounting%20ERP/src/components/financial/money-display.tsx): `MoneyDisplay`, `DebitCreditDisplay`, `CurrencySelector`, `AccountSelector`, `FinancialPeriodSelector`, `StatCard`, `FinancialSummaryCard`.
