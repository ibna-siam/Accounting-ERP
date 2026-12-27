# QuickBooks Online (QBO) Product Research

**Target URL:** `https://quickbooks.intuit.com/`  
**Research Phase:** Phase 0 (Research & Documentation Only)  
**Date:** 2026-12-06  
**Research Methods & Evidence Scope:**
- **REA MCP (`capture_browser_scenario`):** Attempted headless Edge/Chromium launch against `https://quickbooks.intuit.com/`. Navigation failed before the initial state was captured (`Scenario navigation failed before the initial state was captured`), indicating bot/edge protection against automated headless browsers on the public marketing origin.
- **Public Documentation & Web Research:** Official Intuit QuickBooks Online documentation (`quickbooks.intuit.com` support/product pages) and verified third-party accounting comparisons.
- **Limitation:** Authenticated QBO application workspaces (e.g., live General Ledger UI, internal API payloads, and client-side JS bundles behind login) were **not** inspected in Phase 0 due to lack of an active paid/sandbox session and headless navigation block on the marketing origin. All findings below are sourced from public Intuit documentation and are marked accordingly.

---

## 1. Product Architecture

### 1.1 Overall Application Structure & Navigation
- **Shell Layout:** QBO uses a persistent left-hand navigation sidebar (recently updated with customizable pinned apps/bookmarks and an Apps Hub), a top utility bar, and a central workspace canvas.
- **Primary Action Entry:** A prominent **`+ Create`** (or `+ New`) button at the top-left of the navigation menu serves as the universal transaction launcher, grouped into four columns: **Customers**, **Vendors**, **Employees**, and **Other** (e.g., Bank Deposit, Transfer, Journal Entry).
- **Settings & Administration:** Accessed via the **Gear icon (`⚙`)** in the top-right, housing Account and Settings, Manage Users, Chart of Accounts, Audit Log, Reconcile, and Budgeting.
- **Core Navigation Hubs:** Dashboard, Bookmarks/Pinned Apps, Sales (Invoices, Customers, Products & Services), Expenses (Bills, Vendors, Contractors), Accounting (Chart of Accounts, Reconcile), Reports, Payroll, Time, Projects, and Taxes.

### 1.2 Dashboard Functionality
- Central home screen displaying financial overview widgets: Bank Account balances (with feed vs. in-QuickBooks balance), Profit & Loss summary, Expenses breakdown, Invoices status (overdue/open/paid), Sales trend, and a Business Feed / Tasks list.
- Quick-action shortcuts for common workflows (Create Invoice, Record Expense, Add Bank Account).

### 1.3 Company & Organization Management
- **One Company = One Subscription:** Each legal entity/company file requires its own separate QBO subscription.
- **Accountant Portal (QBOA):** QuickBooks Online Accountant provides accounting firms with a multi-client switcher to access multiple client company files without consuming standard user seats.
- **Native Multi-Entity Consolidation:** Not available natively in standard QBO plans; requires third-party consolidation apps or enterprise/Intuit Enterprise Suite add-ons.

### 1.4 User Management & Permissions
- **Role Tiers:**
  - **Primary Admin / Company Admin:** Full access including billing, subscription management, user administration, and all accounting data.
  - **Standard All Access:** Full operational access (sales, expenses, banking, journals, reports) without subscription/billing control.
  - **Limited / Predefined Roles:** Reports Only, Time Tracking Only, or restricted vendor/customer roles on lower tiers.
  - **Custom Role Permissions (QBO Advanced):** Granular checkbox-based access control over specific modules, transaction types, and actions (view, create, edit, delete).
  - **Accountant Users:** External accountants invited to the company file (do not count toward standard user seat limits; typically up to 2 accountant seats).

### 1.5 Subscription Tiers & Feature Restrictions
*(US/Standard tier structure observed in public Intuit documentation)*
- **Simple Start:** 1 user (+ 2 accountant users); Chart of Accounts capped at 250 accounts; basic invoicing, expense tracking, banking, and standard reports; no Bills management, no Multi-Currency, no Classes/Locations, no Inventory.
- **Essentials:** Up to 3 users (+ accountant); adds Bill management, Time Tracking, and Multi-Currency.
- **Plus:** Up to 5 users (+ accountant); adds **Inventory tracking (FIFO)**, **Purchase Orders**, **Project Profitability**, **Budgets**, and up to **40 combined Classes and Locations**.
- **Advanced:** Up to 25 users (+ accountant); unlimited Chart of Accounts, unlimited Classes and Locations, **Custom User Roles**, **Workflow Automation**, custom fields, batch invoicing/expenses, and backup/restore.

---

## 2. Accounting Core

- **Chart of Accounts (COA):** Auto-generated based on industry selection during onboarding. Supports Account Type, Detail Type, Account Number (optional), Name, Description, and Sub-accounts. Includes system-managed accounts: *Accounts Receivable (A/R)*, *Accounts Payable (A/P)*, *Retained Earnings*, *Opening Balance Equity (OBE)*, and *Undeposited Funds*. Accounts cannot be deleted if they have historical transactions—they are made **Inactive**.
- **Double-Entry Bookkeeping:** Enforced underneath all operational forms (Invoices, Bills, Payments, Deposits). Users interact with business forms rather than raw debits/credits for daily operations.
- **Journal Entries:** Manual double-entry forms requiring balanced Debits = Credits. Supports **Reversing** entries (manual toggle/copy with a reversal date) and **Adjusting** entries (flagged for accountant review).
- **General Ledger & Trial Balance:** Real-time ledger updated immediately upon transaction save/post.
- **Accounting Periods & Closing the Books:** Configured via `Gear > Account and Settings > Advanced > Accounting`. Sets a **Closing Date** with two enforcement modes:
  1. Warn only when adding/editing/deleting transactions on or before the closing date.
  2. Warn and require a **Closing Date Password** to modify closed-period transactions.
- **Financial Year Management:** Configurable first month of fiscal year and tax year. Automatic year-end close calculation into Retained Earnings on financial reports (without requiring a manual closing journal entry).
- **Opening Balances:** Entering an opening balance on a bank, asset, or liability account automatically creates an offsetting entry to **Opening Balance Equity (OBE)**, which accountants later reclassify to Retained Earnings or Owner's Equity.

---

## 3. Sales Management (Accounts Receivable)

- **Customer Management:** Customer profiles with contact details, billing/shipping addresses, payment terms (Net 15/30/60), tax exemption status, preferred payment method, and opening balance. Supports Sub-customers (used for projects/jobs).
- **Estimates / Quotations:** Non-posting transactions with statuses (Pending, Accepted, Closed, Rejected). Can be converted directly to an Invoice (including progress invoicing in higher tiers).
- **Invoicing & Recurring Invoices:** Posting A/R transactions (`Dr Accounts Receivable, Cr Income, Cr Sales Tax Payable`). Supports custom templates, line-item discounts, shipping, attachments, and online payment links. **Recurring Transactions** support *Scheduled*, *Reminder*, and *Unscheduled* templates.
- **Credit Memos:** Posting A/R reduction (`Dr Income/Returns, Cr Accounts Receivable`). Can be applied to open invoices or refunded.
- **Customer Payments:** Records payment against one or more open invoices (`Dr Bank or Undeposited Funds, Cr Accounts Receivable`).
- **Undeposited Funds Pattern:** QBO defaults customer payments to an *Undeposited Funds* holding asset account so multiple checks/card batches can be grouped into a single **Bank Deposit** transaction matching the exact bank statement deposit total.

---

## 4. Purchase Management (Accounts Payable)

- **Vendor Management:** Vendor profiles with contact details, 1099 tracking flags (US), payment terms, default expense account, and opening balance.
- **Purchase Orders (Plus & Advanced):** Non-posting commitment documents sent to vendors. Can be copied/converted into a Bill or Expense when goods/services are received.
- **Bills:** Posting A/P transactions (`Dr Expense/Asset/Inventory, Cr Accounts Payable`). Supports due dates, terms, and line-item split by category or item.
- **Expenses & Checks:** Immediate cash/credit-card outflows (`Dr Expense, Cr Bank/Credit Card`) bypassing A/P.
- **Vendor Credits:** Posting A/P reduction (`Dr Accounts Payable, Cr Expense/Asset`). Applied during Bill Payment.
- **Bill Payments:** Settles one or more open bills (`Dr Accounts Payable, Cr Bank/Credit Card`), supporting partial payments and credit application.

---

## 5. Banking & Cash Management

- **Bank Account Management:** Tracks Checking, Savings, Credit Card, and Cash accounts in the COA.
- **Bank Feeds & Imports:** Automated bank/credit card feeds plus manual CSV/QBO/OFX/QFX statement imports.
- **Transaction Matching & Categorization:** Incoming feed lines are presented in a **For Review** queue where users can *Match* to existing posted transactions (invoices, bills, deposits, transfers), *Add* new transactions, or *Exclude* duplicates.
- **Bank Rules:** Deterministic rule engine matching description/bank text/amount conditions to auto-assign payee, category, class/location, and optionally auto-add.
- **Bank Reconciliation:** Statement-based reconciliation workflow: enter Statement Ending Balance and Ending Date, check off cleared transactions until Difference = `0.00`, and finish to lock reconciled status and generate a Reconciliation Report.
- **Bank Transfers:** Dedicated Transfer form (`Dr Destination Bank, Cr Source Bank`) to prevent double-counting across two connected bank feeds.

---

## 6. Financial Reporting

- **Core Statements:** Profit & Loss (Income Statement), Balance Sheet, Statement of Cash Flows, Trial Balance, General Ledger.
- **Operational & Aging Reports:** A/R Aging Summary & Detail, A/P Aging Summary & Detail, Sales by Customer/Product, Expenses by Vendor, Inventory Valuation Summary.
- **Budget vs. Actual (Plus & Advanced):** Compares P&L budgets against actual posted results by month/quarter/year.
- **Cash vs. Accrual Toggle:** Dynamically switchable on individual reports without altering underlying ledger postings.
- **Customization & Export:** Filter by date range, accounting method, classes, locations, customers, vendors; collapse/expand sub-accounts; memorize custom report views; export to PDF/Excel; schedule automated email delivery.

---

## 7. Advanced ERP Features

- **Inventory Management (Plus & Advanced):** Tracks Quantity on Hand (QOH) using **FIFO (First-In, First-Out)** costing. Automatically posts COGS (`Dr COGS, Cr Inventory Asset`) upon sale. Supports inventory quantity/value adjustments.
- **Payroll:** Integrated add-on (Core/Premium/Elite) handling pay runs, tax withholdings, direct deposit, and payroll liability postings.
- **Fixed Assets:** Limited native fixed asset register in QBO; typically tracked via manual COA asset/accumulated depreciation accounts and manual depreciation journal entries (or third-party apps).
- **Tax & VAT:** Dedicated Sales Tax center supporting automated rate calculation by location/agency, tax liability reports, and tax payment recording.
- **Multi-Currency (Essentials+):** Supports foreign-currency customers, vendors, bank accounts, invoices, and bills. Locks entity currency once transactions exist. Tracks realized and unrealized FX gains/losses.
- **Classes & Locations:** Dual-dimension segmentation across transactions (up to 40 combined in Plus; unlimited in Advanced).
- **Project Accounting (Plus & Advanced):** Tracks project income, expenses, labor/time costs, and project profitability.
- **Workflow Automation (Advanced):** Deterministic rule-based approval and reminder workflows (e.g., invoice approval thresholds, overdue payment reminders).

---

## 8. User Experience (UX)

- **Navigation & Layout:** Dense, feature-rich UI; some users report visual clutter due to promotional banners and deep nested menus.
- **Forms & Data Entry:** Modal/full-screen transaction drawers (Invoice, Bill, Expense, Journal Entry) with inline add-new dropdowns for customers, vendors, items, and accounts.
- **Audit Log & History:** Full **Audit Log** (`Gear > Audit log`) retained for 2 years tracking user logins, settings changes, and transaction CRUD; per-transaction **Audit History** available under `More actions`.
- **Search & Shortcuts:** Top search bar for recent transactions and entities; limited keyboard shortcut coverage compared to Xero (`Ctrl+Alt+?` displays context shortcuts).
- **Accessibility & Responsiveness:** Responsive web layout plus dedicated iOS/Android mobile apps supporting invoicing, receipt capture, and mileage tracking.
