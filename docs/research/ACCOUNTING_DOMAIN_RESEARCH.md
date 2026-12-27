# Accounting Domain Research & Engine Specification

**Research Phase:** Phase 0 (Most Critical Research Area)  
**Date:** 2026-12-06  
**Principle:** *The accounting ledger (`JournalEntry` + `JournalLine`) is the immutable Single Source of Truth for all posted financial transactions.*

---

## 1. Fundamental Accounting Equation & Double-Entry Rules

Every posted financial transaction must preserve the fundamental accounting equation:

$$\text{Assets} = \text{Liabilities} + \text{Equity} + (\text{Revenue} - \text{Expenses})$$

### 1.1 Debit & Credit Treatment by Account Classification

| Account Class | Normal Balance | Increase | Decrease | Financial Statement | Year-End Closing Behavior |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Asset** | Debit | Debit | Credit | Balance Sheet | Permanent (rolls forward) |
| **Contra-Asset** *(e.g., Accum. Depreciation)* | Credit | Credit | Debit | Balance Sheet | Permanent (rolls forward) |
| **Liability** | Credit | Credit | Debit | Balance Sheet | Permanent (rolls forward) |
| **Equity** | Credit | Credit | Debit | Balance Sheet | Permanent (rolls forward) |
| **Contra-Equity** *(e.g., Owner's Draw)* | Debit | Debit | Credit | Balance Sheet | Closed to Retained Earnings / Equity |
| **Revenue / Income** | Credit | Credit | Debit | Profit & Loss | Temporary (closed to Retained Earnings) |
| **Cost of Goods Sold (COGS)** | Debit | Debit | Credit | Profit & Loss | Temporary (closed to Retained Earnings) |
| **Expense** | Debit | Debit | Credit | Profit & Loss | Temporary (closed to Retained Earnings) |

### 1.2 Core Invariants
1. **Zero-Sum Balance:** For every `JournalEntry` in base currency:
   $$\sum \text{Debit}_{\text{base}} = \sum \text{Credit}_{\text{base}}$$
   Entries where $\sum \text{Debit} \neq \sum \text{Credit}$ must be rejected at both the domain service layer and database/transaction boundary.
2. **Exact Decimal Arithmetic:** All monetary values must use fixed-point `NUMERIC(19, 4)` (or `NUMERIC(20, 6)` for FX/unit costs) in PostgreSQL and arbitrary-precision decimal math in TypeScript—**never** IEEE-754 floating point (`number`).
3. **Immutability of Posted Entries:** Once a `JournalEntry` is `POSTED`, its lines, amounts, accounts, and posting date **cannot** be updated or deleted. Corrections must be performed via a **Reversing Journal Entry** or an **Adjusting Journal Entry** linked to the original entry.

---

## 2. Journal Posting Lifecycle & Ledger Generation

### 2.1 Document vs. Ledger Separation
Operational documents (Invoices, Bills, Payments, Credit Notes, Bank Transfers, Fixed Asset Depreciation) own business-domain state and line items. When an operational document transitions to a posting state, the **Posting Engine** atomically generates a balanced `JournalEntry` in the same database transaction.

### 2.2 Lifecycle States
- **Operational Document:** `DRAFT` (non-posting) → `AWAITING_APPROVAL` (non-posting, optional) → `POSTED` / `APPROVED` (generates `JournalEntry`) → `PARTIALLY_PAID` / `PAID` → `VOIDED` (generates reversing `JournalEntry`).
- **Manual Journal:** `DRAFT` → `POSTED` → `REVERSED` (if reversed).

### 2.3 System Control Account Guardrails
Following Xero's best practice, system control accounts—**Accounts Receivable**, **Accounts Payable**, **Bank/Cash Accounts**, and **Inventory Asset**—must be flagged `isSystemControl = true` and **protected from direct manual journal entries** (unless an explicit system-override flag is used during opening balance migration). This guarantees the General Ledger always reconciles 100% with the A/R, A/P, Bank, and Inventory sub-ledgers.

---

## 3. Operational Module to Ledger Mappings

| Operational Event | Debit Account(s) | Credit Account(s) | Notes |
| :--- | :--- | :--- | :--- |
| **Sales Invoice Posted** | Accounts Receivable (Asset) | Revenue (Income), Sales Tax/VAT Payable (Liability) | If tracked inventory: also `Dr COGS, Cr Inventory Asset` |
| **Customer Payment Received** | Bank Account *or* Undeposited Funds (Asset) | Accounts Receivable (Asset) | If FX differs from invoice rate: post Realized FX Gain/Loss |
| **Bank Deposit (Batching)** | Bank Account (Asset) | Undeposited Funds (Asset) | Groups multiple customer payments into 1 deposit |
| **Customer Credit Note Posted** | Revenue / Sales Returns (Income), Sales Tax Payable (Liability) | Accounts Receivable (Asset) | Reverses revenue & tax |
| **Supplier Bill Posted** | Expense *or* Inventory Asset *or* Fixed Asset, Input Tax/VAT Receivable (Asset/Liability contra) | Accounts Payable (Liability) | Accrual recognition at bill date |
| **Bill Payment Sent** | Accounts Payable (Liability) | Bank Account (Asset) | If FX differs: post Realized FX Gain/Loss |
| **Vendor Credit Posted** | Accounts Payable (Liability) | Expense *or* Inventory Asset, Input Tax | Reduces A/P |
| **Direct Spend Money / Expense** | Expense (or Asset), Input Tax | Bank / Credit Card (Asset/Liability) | Bypasses A/P |
| **Bank Transfer** | Destination Bank (Asset) | Source Bank (Asset) | Net zero cash impact |
| **Depreciation Run** | Depreciation Expense (Expense) | Accumulated Depreciation (Contra-Asset) | Periodic run per asset |
| **Inventory Adjustment (Shrinkage)** | Inventory Shrinkage / COGS (Expense) | Inventory Asset (Asset) | Immutable adjustment |

---

## 4. Transaction Reversals & Period Closing

### 4.1 Transaction Reversals
- **Voiding an Invoice/Bill/Journal:** Never delete a posted record. Create a mirror-image `JournalEntry` (swapping Debits and Credits) dated either on the original date (if period is open) or the current open date (if original period is locked), linked via `reversesJournalEntryId`.
- **Auto-Reversing Journals:** Manual accruals (e.g., accrued expenses at month-end) can specify `autoReverseDate` (typically 1st of next month). A scheduled BullMQ job posts the mirror reversal on `autoReverseDate`.

### 4.2 Period Closing & Lock Dates
- **Two-Tier Lock Dates (Xero model):**
  1. **Soft Lock Date (`softLockDate`):** Blocks non-Admin/non-Adviser users from creating, editing, approving, or voiding transactions dated `<= softLockDate`.
  2. **Hard Lock Date (`hardLockDate`):** Blocks **all** users (including Admins) from posting or modifying transactions dated `<= hardLockDate`.
- **Fiscal Year-End Retained Earnings:** Profit & Loss accounts are temporary. When generating a Balance Sheet as of date $T$:
  - **Current Year Earnings** = $\sum (\text{Revenue} - \text{Expenses})$ from `fiscalYearStart(T)` to $T$.
  - **Retained Earnings** = Historical Retained Earnings + $\sum (\text{Revenue} - \text{Expenses})$ for all prior closed fiscal years before `fiscalYearStart(T)`.
  - This ensures Balance Sheet equality without requiring destructive year-end zeroing journals, while still supporting explicit year-end close snapshots.

---

## 5. Accrual vs. Cash Basis Accounting

- **Ledger Storage:** All posted transactions are stored on an **Accrual Basis** at the document/posting date.
- **Cash Basis Reporting Transformation:** When a user toggles a report (e.g., P&L) to **Cash Basis**:
  - Revenue is recognized only when **Customer Payments** are applied to Invoices (pro-rated across the invoice's revenue and tax lines).
  - Expenses are recognized only when **Bill Payments** are applied to Bills (plus direct Spend Money / Expense transactions).
  - Unpaid Invoices (A/R) and unpaid Bills (A/P) are excluded from Cash Basis P&L.

---

## 6. Inventory Accounting

- **Tracked vs. Untracked Items:** Untracked items post directly to Expense on purchase and Revenue on sale. Tracked items maintain stock quantity and asset valuation.
- **Valuation Methods:**
  - **Weighted Average Cost (Baseline - Xero model):**
    $$\text{New Avg Cost} = \frac{\text{Existing Inventory Value} + \text{Purchase Cost}}{\text{Existing Qty} + \text{Purchased Qty}}$$
    On sale: $\text{COGS} = \text{Sold Qty} \times \text{Current Avg Cost}$.
  - **FIFO (Extensible - QBO model):** Maintain `InventoryCostLayer` records per purchase receipt (`remainingQty`, `unitCost`, `receivedAt`) and consume oldest layers first on sale.
- **Negative Inventory Guardrail:** Configurable organization policy (warn or block) when selling more units than on hand, because negative stock distorts average/FIFO costing.

---

## 7. Fixed Assets & Depreciation

- **Asset Lifecycle:** `DRAFT` → `REGISTERED` (capitalized via Bill or Opening Balance) → `DEPRECIATING` → `DISPOSED` (sold or written off, posting Gain/Loss on Disposal).
- **Depreciation Methods:**
  - **Straight-Line:** $\text{Annual Depreciation} = \frac{\text{Cost} - \text{Residual Value}}{\text{Useful Life (Years)}}$
  - **Diminishing Value (Declining Balance):** $\text{Period Depreciation} = \text{Book Value} \times \text{Rate} \times \frac{\text{Days in Period}}{\text{Days in Year}}$
- **Period Run & Rollback:** Depreciation runs generate `JournalEntry` batches per period and record `AssetDepreciationEntry` rows. Administrators can **Roll Back** a depreciation run (if the period is not hard-locked), which voids/reverses the generated depreciation journals atomically.

---

## 8. Tax & VAT Accounting

- **Tax Engine:** Line-item tax calculation supporting:
  - **Tax Exclusive** (`Line Net + Tax = Line Gross`) and **Tax Inclusive** (`Line Gross` contains embedded tax).
  - **Compound / Multi-component Taxes** (e.g., State + Local, or GST + PST).
- **Tax Control Accounts:**
  - Sales Tax / Output VAT collected → **Credits** `Tax Payable` (Liability).
  - Purchase Tax / Input VAT paid (if recoverable) → **Debits** `Tax Payable` (reducing net liability) or `Input Tax Receivable` (Asset).
  - Non-recoverable purchase tax → capitalized into the underlying Expense or Asset cost.

---

## 9. Multi-Currency Accounting

- **Base Currency:** Every organization has one immutable `baseCurrency` (e.g., `USD`, `GBP`, `AUD`, `BDT`).
- **Transaction Currency:** Invoices, Bills, Bank Accounts, and Contacts can use foreign currencies.
- **Dual-Amount Storage:** Every `JournalLine` stores:
  - `currencyCode` (transaction currency)
  - `exchangeRate` (rate to base currency at transaction date)
  - `debitAmount` / `creditAmount` (in transaction currency)
  - `baseDebitAmount` / `baseCreditAmount` (in base currency, rounded to base currency precision)
- **Realized FX Gain/Loss:** When a foreign-currency Invoice (booked at rate $R_1$) is paid (settled at rate $R_2$), the difference $(R_2 - R_1) \times \text{Amount}$ is automatically posted to **Realized Foreign Exchange Gain/Loss**.
- **Unrealized FX Revaluation:** Period-end revaluation of open A/R, A/P, and foreign bank balances at the closing spot rate, auto-reversing on the first day of the next period.

---

## 10. Financial Statement Generation

All financial statements are deterministic projections of the posted `JournalLine` table:
1. **Trial Balance:** Sum of `baseDebitAmount` and `baseCreditAmount` per Account as of date $T$ (must balance: $\sum \text{Debits} = \sum \text{Credits}$).
2. **Profit & Loss (Income Statement):** Net activity (`Credit - Debit` for Revenue; `Debit - Credit` for COGS/Expenses) over `[startDate, endDate]`, optionally grouped/filtered by Tracking Dimensions.
3. **Balance Sheet:** Cumulative balances from inception through `asOfDate` for Assets, Liabilities, and Equity + computed Current Year Earnings + prior Retained Earnings.
4. **Cash Flow Statement (Indirect Method):** Starts from Net Income, adjusts for non-cash items (Depreciation, Unrealized FX), and computes working capital changes ($\Delta \text{A/R}$, $\Delta \text{Inventory}$, $\Delta \text{A/P}$, Financing, Investing) to reconcile Opening Cash to Closing Cash.
5. **A/R & A/P Aging:** Open Invoices/Bills bucketed by `(asOfDate - dueDate)` into `Current`, `1–30`, `31–60`, `61–90`, and `90+` days.
