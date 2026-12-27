# User Workflow & UX Analysis

**Research Phase:** Phase 0  
**Date:** 2026-12-06  

---

## 1. Navigation & Information Architecture

Combining Xero's clean minimalist clarity with QBO's quick-action accessibility:
- **Top Header Bar:**
  - **Organization Switcher** (left): Instant switching across organizations/companies user belongs to.
  - **Global Search (`/`)**: Command-palette style search jumping to Invoices, Bills, Contacts, Accounts, Reports, or Actions.
  - **Quick Create (`+`)**: Universal launcher for Invoice, Bill, Expense, Payment, Quote, Purchase Order, Manual Journal, Contact.
  - **Notifications Bell**: Deterministic system alerts (overdue invoices, failed bank feed syncs, scheduled recurring jobs, period lock reminders).
  - **User & Settings Menu**.
- **Left Sidebar (Collapsible):**
  - **Dashboard**
  - **Sales** (Invoices, Quotes, Credit Notes, Customers, Products & Services)
  - **Purchases** (Bills, Purchase Orders, Expenses, Vendor Credits, Vendors)
  - **Banking** (Bank Accounts, Feeds & Reconciliation, Cash Coding, Bank Rules, Transfers, Deposits)
  - **Accounting** (Chart of Accounts, Manual Journals, Fixed Assets, Period Locks, Tax/VAT)
  - **Projects & Budgets** (Projects, Time Tracking, Budgets)
  - **Reports** (Financial Statements, Aging, Tax, Custom Saved Reports)
  - **Settings** (Organization Profile, Users & Roles, Currencies, Tracking Dimensions, Audit Log)

---

## 2. Core User Workflows

### 2.1 Order-to-Cash (O2C)
1. **Create Quote (Optional):** `Draft → Sent → Accepted` → 1-click **Convert to Invoice**.
2. **Create & Approve Invoice:** Select Contact, Issue/Due Date, Currency, Line Items (Item/Account, Qty, Unit Price, Tax Rate, Tracking Dimensions). Save as `DRAFT` or `APPROVE & POST` (posts A/R + Revenue + Tax to GL).
3. **Record Payment:** Apply full/partial payment or Credit Note to Invoice(s). Deposit directly to Bank Account or to **Undeposited Funds** for batch deposit.
4. **Match in Bank Reconciliation:** Match deposit/payment against incoming bank feed line.

### 2.2 Procure-to-Pay (P2P)
1. **Create Purchase Order (Optional):** `Draft → Issued` → **Copy to Draft Bill**.
2. **Enter & Approve Bill:** Enter supplier invoice number, dates, line items, tax, and attach PDF/receipt (stored in S3). `DRAFT → AWAITING_APPROVAL → APPROVED/POSTED`.
3. **Pay Bills (Single or Batch):** Select one or more `AWAITING_PAYMENT` bills, apply Vendor Credits if any, and post Bill Payment (or export Batch Payment file).
4. **Match in Bank Reconciliation:** Match bank withdrawal to Bill Payment.

### 2.3 Bank Reconciliation & Cash Coding (Xero-Inspired)
1. **Import / Sync:** Bank feed lines arrive in `UNRECONCILED` state.
2. **Deterministic Matching Engine:**
   - Exact amount + date window match against posted Invoices/Bills/Payments/Transfers → suggest **Match**.
   - Priority-ordered **Bank Rules** match payee/description/amount → suggest **Create** (Spend/Receive Money or Transfer).
3. **Side-by-Side Reconciliation View:** Left column = Bank Statement Lines; Right column = Match / Create / Transfer / Discuss tabs. One-click **OK** reconciles and posts if creating new.
4. **Cash Coding Grid:** High-density spreadsheet table for bulk-categorizing dozens of statement lines with keyboard navigation (`Tab`, `Enter`, `Arrow` keys).
5. **Statement Verification:** Compare Book Balance vs. Statement Balance and lock reconciled lines.

### 2.4 Period-End Close
1. Review uncoded bank feed lines and Draft invoices/bills.
2. Run Fixed Asset Depreciation for the period.
3. Post Manual / Auto-Reversing Accrual & Prepayment Journals.
4. Review Trial Balance, P&L, Balance Sheet, and A/R & A/P Aging.
5. Set **Soft Lock Date** (locks standard users) and **Hard Lock Date** (locks all users after final review).

---

## 3. Data-Entry, Tables, Search & Accessibility Standards

- **Forms & Line-Item Grids:** Keyboard-first line-item entry (`Tab` across Item, Description, Qty, Price, Account, Tax, Tracking; `Enter` or `Ctrl+Enter` to add row/save). Inline "Quick Add" modals for creating a Contact or Account without losing form state.
- **Tables & Filtering:** Server-side pagination, multi-column sorting, status tabs (`All`, `Draft`, `Awaiting Approval`, `Awaiting Payment`, `Overdue`, `Paid`), date-range presets, and CSV export.
- **Search:** Global `/` command palette + per-table debounced search across document numbers, contact names, references, and amounts.
- **Responsive Behavior:** Desktop-first productivity for heavy grids (Cash Coding, Journals, Reports) with responsive mobile/tablet views for Dashboard, Invoice creation, Bill approval, and Expense/Receipt capture.
- **Accessibility (WCAG 2.1 AA):** Full keyboard navigability, semantic HTML (`<table>`, `<dialog>`, proper `<label>` associations), visible focus rings, ARIA live regions for form validation/toast notifications, and high-contrast status badges (never relying on color alone).
