# Xero Product Research

**Target URL:** `https://www.xero.com/`  
**Research Phase:** Phase 0 (Research & Documentation Only)  
**Date:** 2026-12-06  
**Research Methods & Evidence Scope:**
- **REA MCP (`capture_browser_scenario`):** Successfully launched headless Edge/Chromium against `https://www.xero.com/` (Evidence ID: `ev_78d9119e518034e4415cf9e7d6fc4638b379e85869238c3a440392a940f6e295`, view ID: `ev_f534f85addf76cbd6a059b347f7cbaa17cb26588d01413b73a32248906897e62`), confirming live origin reachability (`https://www.xero.com/`, status completed, duration 7,811 ms).
- **Public Documentation & Web Research:** Official Xero product pages (`xero.com`) and Xero Central documentation (`central.xero.com`).
- **Limitation:** Authenticated Xero organization workspaces (e.g., live bank reconciliation UI, internal API payloads, and client-side JS bundles behind login) were **not** inspected in Phase 0 due to lack of an active paid/demo organization session. All internal workflow details below are sourced from official Xero Central documentation.

---

## 1. Product Architecture

### 1.1 Overall Application Structure & Navigation
- **Shell Layout:** Xero uses a clean, fixed horizontal top navigation bar with dropdown menus: **Dashboard**, **Business**, **Accounting**, **Projects** (if enabled), **Payroll** (if enabled), **Contacts**, and **Reports** (or Reporting).
- **Utility Controls:** Top-right utility icons include **Quick Add (`+`)** for rapid creation of Invoices, Bills, Contacts, Quotes, Purchase Orders, and Manual Journals; **Global Search (`/`)**; **Notifications**; **Help**; and **Organization Switcher / Settings** (top-left organization name menu).
- **Design Philosophy:** Minimalist, accounting-first layout designed to reduce visual clutter and prioritize daily bank reconciliation and cash flow visibility.

### 1.2 Dashboard Functionality
- Customizable home screen displaying key widgets:
  - **Bank Accounts:** Live bank balance vs. Xero statement balance, plus a prominent **"Reconcile X items"** call-to-action button for each account.
  - **Account Watchlist:** User-selected COA accounts tracked directly on the dashboard.
  - **Invoices Owed to You & Bills You Need to Pay:** Mini-summaries with bar charts (Draft, Awaiting Payment, Overdue).
  - **Total Cash In and Out:** Multi-month bar chart comparison.

### 1.3 Company & Organization Management
- **One Organization = One Subscription:** Each legal entity has its own Xero organization and subscription.
- **Xero HQ & Organization Switcher:** Accountants and multi-entity users can switch rapidly between organizations from the top-left organization menu or manage clients centrally via Xero HQ.
- **Native Multi-Entity Consolidation:** Not built into standard plans; handled via external reporting/consolidation integrations.

### 1.4 User Management & Permissions
- **Unlimited Users:** Most Xero plans include **unlimited users** at no additional per-user fee, differentiated by role.
- **Preset Role Architecture:** Xero uses structured preset roles with optional capability toggles rather than arbitrary per-field custom roles:
  - **Subscriber:** Owns the billing subscription.
  - **Administrator (formerly Adviser):** Full access to all accounting, Chart of Accounts, conversion balances, fixed asset depreciation runs/rollbacks, and lock dates.
  - **Standard:** Operational access (invoices, bills, contacts, bank reconciliation) with optional toggles for *Cash Coding*, *Manual Journals*, *Reports*, and *Manage Users*. Cannot set lock dates.
  - **Invoice Only (Sales / Purchases / Draft Only):** Restricted data-entry roles for staff who only create quotes/invoices or enter bills.
  - **Read Only:** View-only access to reports and transactions.

### 1.5 Subscription Tiers & Feature Restrictions
*(Note: Xero uses different tier names by region—e.g., Starter/Standard/Premium in UK/Global vs. Early/Growing/Established in the US)*
- **Starter / Early:** Capped monthly volume (e.g., ~20 invoices/quotes and 5–10 bills per month); includes bank reconciliation, Hubdoc receipt capture, and basic reports.
- **Standard / Growing:** Unlimited invoices, quotes, and bills; adds **Bulk Reconciliation / Cash Coding** and **Budget Manager** (with tier-based budget limits in some regions).
- **Premium / Established:** Adds **Multi-Currency** support, **Xero Projects**, **Xero Expenses**, and advanced analytics.

---

## 2. Accounting Core

- **Chart of Accounts (COA):** Country- and industry-specific default COA with alphanumeric/numeric **Account Codes** (e.g., `200 Sales`, `400 Advertising`), Account Type, Name, Tax Rate default, and Description. System accounts (A/R, A/P, Retained Earnings, Historical Adjustment, Rounding, Unrealized/Realized Currency Gains) are protected. Unused accounts can be **Archived** (soft-deleted) rather than hard-deleted if referenced.
- **Double-Entry Bookkeeping:** Strictly enforced across all approved transactions. Transactions progress through explicit lifecycle states: **Draft → Awaiting Approval → Awaiting Payment → Paid** (or **Voided**).
- **Manual Journals & Auto-Reversing Journals:**
  - Debits must equal Credits before posting.
  - **System Control Account Protection:** Xero **prohibits** posting manual journals directly to system control accounts such as *Accounts Receivable*, *Accounts Payable*, and *Bank Accounts* to preserve sub-ledger integrity.
  - **Auto-Reversing Date:** Manual journals natively support specifying an auto-reversing date (e.g., first day of the next month), automatically generating the mirror-image reversal journal.
- **Lock Dates (Period Closing):**
  - Configured by Administrators under `Accounting > Advanced > Financial settings`.
  - Two-tier lock model:
    1. **Stop all users (except Advisers/Administrators):** Prevents standard users from adding/editing/deleting transactions on or before the lock date.
    2. **Stop all users (including Advisers/Administrators):** Total lockdown of historical periods; no postings allowed unless the Administrator explicitly removes/changes the lock date.
- **Financial Year & Conversion Balances:** Configurable financial year-end. Initial setup uses **Conversion Balances** (equivalent to opening balances) with a **Historical Adjustment** system account if trial balance debits/credits do not yet balance.

---

## 3. Sales Management (Accounts Receivable)

- **Contacts (Unified Customer & Supplier Directory):** Xero maintains a unified **Contacts** directory where a single contact can be both a Customer and a Supplier, avoiding duplicate records.
- **Quotes:** Non-posting proposals with statuses (Draft, Sent, Accepted, Declined, Invoiced). Convertible directly into an Invoice or linked to Xero Projects.
- **Invoicing & Repeating Invoices:** Posting A/R documents (`Dr Accounts Receivable, Cr Revenue, Cr Tax`). Supports online payment gateways (Stripe, PayPal, GoCardless), automated invoice reminders, and **Repeating Invoices** (Draft, Approve, or Approve & Send schedules).
- **Credit Notes:** Issued against approved invoices or as standalone customer credits (`Dr Revenue, Cr Accounts Receivable`). Can be allocated to open invoices or refunded.
- **Customer Payments & Overpayments:** Payments are recorded directly against invoices (`Dr Bank, Cr Accounts Receivable`). Overpayments/prepayments are tracked cleanly as customer credit balances.

---

## 4. Purchase Management (Accounts Payable)

- **Suppliers (Contacts):** Managed in the unified Contacts model with default purchase account, tax rate, and bank account details (for batch payments).
- **Purchase Orders:** Non-posting orders sent to suppliers (`Business > Purchase orders`). Easily copied into a Draft Bill upon receipt of goods/invoice.
- **Bills:** Posting A/P documents (`Dr Expense/Asset, Cr Accounts Payable`) with Draft, Awaiting Approval, and Awaiting Payment workflows.
- **Spend Money:** Direct bank/card outflow transactions (`Dr Expense, Cr Bank`) created during bank reconciliation or directly from a bank account without an A/P bill.
- **Supplier Credit Notes:** Reduce A/P balance and can be allocated against open bills.
- **Batch Payments:** Groups multiple *Awaiting Payment* bills into a single payment batch and exports an ABA/bank payment file for upload to online banking portals.

---

## 5. Banking & Cash Management

- **Live Bank Feeds:** Direct API/partner feeds from 21,000+ financial institutions plus manual CSV/OFX/QIF imports.
- **Side-by-Side Reconciliation Screen:** Xero's signature UX—bank statement lines appear on the left, and Xero's suggested matches or quick-create tabs (*Match*, *Create*, *Transfer*, *Discuss*) appear on the right.
- **Cash Coding (Standard & Premium):** High-speed spreadsheet-like grid for bulk-categorizing and reconciling dozens of uncoded bank statement lines at once using rules, account codes, tax rates, and tracking categories.
- **Bank Rules:** Priority-ordered deterministic rule engine (evaluated top-to-bottom) for *Spend Money*, *Receive Money*, and *Transfer* transactions based on payee, description, reference, or amount.
- **Bank Transfers:** Recorded as dedicated transfer transactions between two bank accounts to prevent duplicate income/expense recognition.

---

## 6. Financial Reporting

- **Real-Time Reports:** Profit and Loss, Balance Sheet, Statement of Cash Flows, Trial Balance, General Ledger, Aged Receivables/Payables, Executive Summary, and Tax/VAT returns.
- **Report Customization:** Modern reporting engine supporting custom column layouts, period comparisons, variance columns, filtering by **Tracking Categories**, and saving custom report templates.
- **Cash vs. Accrual:** Toggleable at report runtime.
- **Collaboration & Export:** Live report sharing, annotations/footnotes, and export to PDF, Excel, or Google Sheets.

---

## 7. Advanced ERP Features

- **Tracked Inventory (Average Cost):** Xero tracks stock quantities and values using **Weighted Average Cost** (`Total Approved Purchase Value ÷ Total Units Purchased`). Automatically posts COGS on invoice approval. Supports inventory balance adjustments (*Increase*, *Decrease*, *Revaluation*), which are immutable once posted.
- **Fixed Assets (Native Module):** Built-in Fixed Asset Register! Configure Asset Types with default asset, accumulated depreciation, and depreciation expense accounts plus depreciation method (Straight-Line, Diminishing Value, Full Depreciation). Administrators can **Run Depreciation** by period and **Roll Back Depreciation** (up to one financial year at a time) if corrections are needed.
- **Payroll:** Native regional payroll modules (varies by country: AU STP, UK HMRC RTI, NZ, US integrations) that automatically post wage and tax liability journals upon pay run completion.
- **Tax & VAT:** Automated tax rate calculation on line items, regional tax return preparation (e.g., UK MTD VAT, AU BAS), and tax payment tracking.
- **Multi-Currency (Premium / Established):** Daily FX rates, multi-currency invoicing/bills/bank accounts, and automatic calculation of **Realized** and **Unrealized** FX gains/losses.
- **Tracking Categories:** Up to **2 active Tracking Categories** per organization (e.g., *Region* and *Department*), each supporting multiple options (recommended < 100 per category) assigned at the line-item level.
- **Projects & Budget Manager:** Xero Projects tracks time, expenses, quotes, and profitability; Budget Manager supports P&L budgets with spreadsheet import/export and Budget Variance reports.

---

## 8. User Experience (UX)

- **Clean Minimalist UI:** Widely praised for low visual clutter, consistent typography, and intuitive side-by-side bank reconciliation.
- **Keyboard Efficiency & Global Search:** Global "Do Everything" search accessible via `/` shortcut to jump directly to invoices, contacts, or reports; grid navigation shortcuts in Cash Coding and invoice line items.
- **History & Notes:** Every transaction includes a chronological **History & Notes** audit trail at the bottom of the screen showing creation, edits, approvals, emails sent, and user notes.
- **Mobile & Document Capture:** Dedicated mobile apps plus **Hubdoc** integration for receipt/bill OCR and document storage.
