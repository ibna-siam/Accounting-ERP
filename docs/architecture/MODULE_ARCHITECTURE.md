# Module Architecture (25 Domain Modules)

**Phase:** Phase 1  
**Date:** 2026-12-06  

All 25 modules live under `src/modules/<module-name>/` inside the modular monolith. Every module exposes a clean TypeScript service API, enforces `companyId`/`organizationId` scoping, and routes all GL postings through `AccountingPostingService`.

---

## 1. Identity and Authentication (`identity`)
- **Purpose:** Manage user accounts, authentication sessions, MFA, and password/token lifecycle.
- **Main Features:** Sign-up, sign-in, MFA, session management, API session verification.
- **Core Entities:** `User`, `Session`, `Account` (auth provider), `Verification`.
- **Responsibilities:** Integrate Better Auth; provide `requireSession()` context helper.
- **Dependencies:** None (foundational).
- **Required Services:** `AuthService`, `SessionService`.
- **Accounting Impact:** None (provides `actorUserId` for audit logs).
- **Permissions:** Public auth endpoints; authenticated user profile management.

## 2. Organization and Company Management (`tenancy`)
- **Purpose:** Manage multi-tenant hierarchy (Organizations → Companies), memberships, roles, and RBAC.
- **Main Features:** Create/switch Organizations & Companies, invite users, Custom Role builder, capability checks.
- **Core Entities:** `Organization`, `Company`, `OrganizationMember`, `CompanyMember`, `Role`, `Permission`, `RolePermission`.
- **Responsibilities:** Enforce tenant isolation and `requirePermission(companyId, perm)`.
- **Dependencies:** `identity`.
- **Required Services:** `OrganizationService`, `CompanyService`, `RbacService`.
- **Accounting Impact:** Owns company-level base currency and legal entity boundary.
- **Permissions:** `org:manage`, `company:create`, `company:settings`, `rbac:manage`.

## 3. Accounting Configuration (`accounting-config`)
- **Purpose:** Manage fiscal years, accounting periods, two-tier lock dates, and posting policies.
- **Main Features:** Fiscal year-end config, Soft/Hard Lock Dates, period open/close, costing method policy.
- **Core Entities:** `FiscalYear`, `AccountingPeriod`, `PeriodLockHistory`.
- **Responsibilities:** Validate whether a `postingDate` is open for a given user role.
- **Dependencies:** `tenancy`.
- **Required Services:** `PeriodLockService`, `FiscalYearService`.
- **Accounting Impact:** Gates all GL postings and reversals by date.
- **Permissions:** `period:view`, `period:soft_lock`, `period:hard_lock`, `accounting_config:edit`.

## 4. Chart of Accounts (`coa`)
- **Purpose:** Manage the hierarchical Chart of Accounts per Company.
- **Main Features:** Industry-seeded COA templates, account codes, Account Types/Sub-Types, `isSystemControl` protection, soft-archive.
- **Core Entities:** `Account`, `AccountCategory`.
- **Responsibilities:** Enforce unique account codes per company; prevent deletion of posted accounts.
- **Dependencies:** `tenancy`.
- **Required Services:** `ChartOfAccountsService`.
- **Accounting Impact:** Defines classification (`Asset`, `Liability`, `Equity`, `Revenue`, `COGS`, `Expense`) and normal balance for all ledger lines.
- **Permissions:** `coa:view`, `coa:create`, `coa:edit`, `coa:archive`.

## 5. Journal and Ledger Engine (`ledger`)
- **Purpose:** Authoritative double-entry General Ledger and atomic Posting Engine.
- **Main Features:** Atomic journal posting, Manual Journals, Auto-Reversing Journals, Adjusting entries, Void/Reversal linking, Opening/Conversion Balances.
- **Core Entities:** `JournalEntry`, `JournalLine`, `ReversalSchedule`, `OpeningBalanceBatch`.
- **Responsibilities:** Enforce $\sum \text{baseDebit} = \sum \text{baseCredit}$, immutability of posted rows, control-account guardrails, idempotency.
- **Dependencies:** `tenancy`, `accounting-config`, `coa`, `multi-currency`.
- **Required Services:** `AccountingPostingService`, `ManualJournalService`, `OpeningBalanceService`.
- **Accounting Impact:** **Single Source of Truth** for all posted financial data.
- **Permissions:** `journal:view`, `journal:create`, `journal:post`, `journal:reverse`.

## 6. Sales and Invoicing (`sales`)
- **Purpose:** Manage Order-to-Cash (O2C) lifecycle and Accounts Receivable sub-ledger.
- **Main Features:** Quotes, Invoices, Recurring Invoices, Credit Notes, Customer Payments, Undeposited Funds & Bank Deposits.
- **Core Entities:** `Quote`, `Invoice`, `InvoiceLine`, `CreditNote`, `CustomerPayment`, `PaymentAllocation`, `BankDeposit`, `RecurringInvoiceSchedule`.
- **Responsibilities:** Manage document lifecycle (`DRAFT → APPROVED → PAID/VOIDED`); emit A/R, Revenue, Tax, and COGS postings.
- **Dependencies:** `customers`, `coa`, `tax`, `ledger`, `inventory`, `documents`.
- **Required Services:** `QuoteService`, `InvoiceService`, `CreditNoteService`, `CustomerPaymentService`.
- **Accounting Impact:** Debits A/R on Invoice approval; Credits A/R & Debits Bank/Undeposited Funds on Payment.
- **Permissions:** `sales:view`, `sales:create`, `sales:approve`, `sales:void`, `payment:receive`.

## 7. Customers (`customers`)
- **Purpose:** Customer-specific view and A/R metadata over the unified Contacts directory.
- **Main Features:** Customer profiles, payment terms, credit limits, tax exemptions, A/R balance summary, sub-customers.
- **Core Entities:** `Contact` (`isCustomer = true`), `ContactAddress`.
- **Responsibilities:** Maintain customer master data without duplicating vendor records.
- **Dependencies:** `tenancy`, `multi-currency`.
- **Required Services:** `ContactService` (shared unified contact repository).
- **Accounting Impact:** Supplies default A/R account, currency, and tax exemptions.
- **Permissions:** `contact:view`, `contact:create`, `contact:edit`, `contact:archive`.

## 8. Purchases and Bills (`purchases`)
- **Purpose:** Manage Procure-to-Pay (P2P) lifecycle and Accounts Payable sub-ledger.
- **Main Features:** Purchase Orders, Bills, Vendor Credits, Bill Payments, Batch Payment bank file export.
- **Core Entities:** `PurchaseOrder`, `Bill`, `BillLine`, `VendorCredit`, `BillPayment`, `BillPaymentAllocation`.
- **Responsibilities:** PO-to-Bill conversion, approval workflow, A/P & Expense/Inventory/Asset postings.
- **Dependencies:** `vendors`, `coa`, `tax`, `ledger`, `inventory`, `documents`.
- **Required Services:** `PurchaseOrderService`, `BillService`, `VendorCreditService`, `BillPaymentService`.
- **Accounting Impact:** Credits A/P on Bill approval; Debits A/P & Credits Bank on Bill Payment.
- **Permissions:** `purchases:view`, `purchases:create`, `purchases:approve`, `purchases:void`, `bill:pay`.

## 9. Vendors (`vendors`)
- **Purpose:** Vendor/Supplier view and A/P metadata over the unified Contacts directory.
- **Main Features:** Vendor profiles, payment terms, bank details for batch payments, 1099/tax ID tracking.
- **Core Entities:** `Contact` (`isVendor = true`), `VendorBankDetail`.
- **Responsibilities:** Maintain supplier master data and default expense/tax mappings.
- **Dependencies:** `tenancy`, `multi-currency`.
- **Required Services:** `ContactService`.
- **Accounting Impact:** Supplies default A/P account, currency, and expense defaults.
- **Permissions:** `contact:view`, `contact:create`, `contact:edit`, `contact:archive`.

## 10. Expenses (`expenses`)
- **Purpose:** Direct cash/card outlays and employee expense claims bypassing A/P Bills.
- **Main Features:** Spend Money, Credit Card expenses, Mileage/Expense Claims, Receipt attachment.
- **Core Entities:** `Expense`, `ExpenseLine`, `ExpenseClaim`.
- **Responsibilities:** Immediate `Dr Expense / Tax, Cr Bank or Credit Card` postings upon approval.
- **Dependencies:** `coa`, `tax`, `banking`, `ledger`, `documents`.
- **Required Services:** `ExpenseService`.
- **Accounting Impact:** Direct cash/card expense recognition without A/P sub-ledger.
- **Permissions:** `expense:view`, `expense:create`, `expense:approve`, `expense:void`.

## 11. Banking and Reconciliation (`banking`)
- **Purpose:** Manage bank/card accounts, statement imports, deterministic rules, and reconciliation.
- **Main Features:** Bank Accounts, CSV/OFX/QIF imports, priority-ordered Bank Rules (no AI), Side-by-Side Reconciliation, Cash Coding bulk grid, Bank Transfers.
- **Core Entities:** `BankAccount`, `BankFeedLine`, `BankRule`, `ReconciliationSession`, `BankTransfer`.
- **Responsibilities:** Match feed lines to posted ledger transactions or create Spend/Receive Money; verify statement balances.
- **Dependencies:** `coa`, `ledger`, `sales`, `purchases`, `expenses`.
- **Required Services:** `BankImportService`, `BankRuleEngine`, `ReconciliationService`, `CashCodingService`.
- **Accounting Impact:** Posts Transfers, Spend/Receive Money, and marks `JournalLine` cleared/reconciled.
- **Permissions:** `banking:view`, `banking:import`, `banking:reconcile`, `banking:rule_manage`.

## 12. Financial Reporting (`reporting`)
- **Purpose:** Generate real-time GAAP/IFRS financial statements and operational reports from the GL.
- **Main Features:** Trial Balance, P&L, Balance Sheet, Cash Flow Statement, General Ledger, A/R & A/P Aging, Cash vs. Accrual toggle, Saved Reports, CSV/PDF export.
- **Core Entities:** `SavedReport`, `ReportSchedule`.
- **Responsibilities:** Aggregate posted `journal_lines`; compute Current Year Earnings & Retained Earnings dynamically.
- **Dependencies:** `ledger`, `coa`, `accounting-config`, `sales`, `purchases`.
- **Required Services:** `FinancialStatementService`, `AgingReportService`, `ReportExportService`.
- **Accounting Impact:** Read-only projection of the authoritative GL.
- **Permissions:** `report:view_financial`, `report:view_operational`, `report:export`, `report:schedule`.

## 13. Tax and VAT (`tax`)
- **Purpose:** Configurable indirect tax calculation and Tax/VAT return preparation.
- **Main Features:** Multi-component Tax Rates (inclusive/exclusive, compound), Tax Control account mapping, Tax Summary & Return reports.
- **Core Entities:** `TaxRate`, `TaxComponent`, `TaxReturn`.
- **Responsibilities:** Compute deterministic line-item tax; route Output/Input tax to Tax Payable/Receivable accounts.
- **Dependencies:** `coa`, `ledger`.
- **Required Services:** `TaxCalculationService`, `TaxReturnService`.
- **Accounting Impact:** Credits/Debits Tax Control accounts on Sales, Purchases, and Tax Payments.
- **Permissions:** `tax:view`, `tax:manage`, `tax:file`.

## 14. Inventory (`inventory`)
- **Purpose:** Tracked item catalog, stock quantities, valuation, and automated COGS.
- **Main Features:** Tracked vs. Untracked items, Weighted Average Cost (baseline) & FIFO cost layers, Stock Adjustments, Negative Inventory policy.
- **Core Entities:** `Item`, `InventoryMovement`, `InventoryCostLayer`, `InventoryAdjustment`.
- **Responsibilities:** Update stock balances and emit `Dr COGS, Cr Inventory Asset` on Invoice approval.
- **Dependencies:** `coa`, `ledger`.
- **Required Services:** `ItemService`, `InventoryValuationService`, `InventoryAdjustmentService`.
- **Accounting Impact:** Maintains Inventory Asset and COGS synchronization.
- **Permissions:** `inventory:view`, `inventory:manage`, `inventory:adjust`.

## 15. Payroll (`payroll`) — *P3 Deferred Scope*
- **Purpose:** Employee pay runs, statutory withholdings, and wage/tax GL postings.
- **Main Features:** Employee profiles, Earnings/Deduction templates, Pay Runs, Payroll Journal API.
- **Core Entities:** `Employee`, `PayRun`, `PaySlip`.
- **Responsibilities:** Calculate pay runs (or ingest external payroll journals) and post `Dr Wage Expense, Cr Wages Payable / Tax Payable`.
- **Dependencies:** `coa`, `ledger`, `banking`.
- **Required Services:** `PayrollService`.
- **Accounting Impact:** Posts wage expense and payroll liabilities.
- **Permissions:** `payroll:view`, `payroll:run`, `payroll:admin`.

## 16. Fixed Assets (`fixed-assets`)
- **Purpose:** Native Fixed Asset Register, automated depreciation, and period rollback.
- **Main Features:** Asset Types, Asset Registration, Straight-Line & Diminishing Value depreciation runs, Atomic Rollback, Disposals.
- **Core Entities:** `AssetType`, `FixedAsset`, `DepreciationRun`, `AssetDepreciationEntry`.
- **Responsibilities:** Calculate period depreciation; emit batch journals; atomically reverse on rollback.
- **Dependencies:** `coa`, `ledger`, `accounting-config`.
- **Required Services:** `FixedAssetService`, `DepreciationService`.
- **Accounting Impact:** Posts `Dr Depreciation Expense, Cr Accumulated Depreciation` and Gain/Loss on Disposal.
- **Permissions:** `assets:view`, `assets:manage`, `assets:run_depreciation`, `assets:rollback`.

## 17. Budgeting and Forecasting (`budgeting`)
- **Purpose:** Deterministic P&L/Balance Sheet budgets and variance analysis.
- **Main Features:** Multi-period Budgets, CSV import/export, Dimension-level budgets, Budget vs. Actual reports.
- **Core Entities:** `Budget`, `BudgetLine`.
- **Responsibilities:** Store target amounts by Account/Period/Dimension; compute deterministic variances (no AI).
- **Dependencies:** `coa`, `reporting`, `accounting-config`.
- **Required Services:** `BudgetService`, `BudgetVarianceService`.
- **Accounting Impact:** Non-posting (planning & comparison only).
- **Permissions:** `budget:view`, `budget:manage`.

## 18. Project Accounting (`projects`)
- **Purpose:** Track job/project revenue, costs, time, and profitability.
- **Main Features:** Projects, Tasks, Time Entries, Expense/Bill/Invoice linking, Project Profitability report.
- **Core Entities:** `Project`, `ProjectTask`, `TimeEntry`.
- **Responsibilities:** Tag operational lines with `projectId` and aggregate project P&L.
- **Dependencies:** `customers`, `sales`, `purchases`, `expenses`, `reporting`.
- **Required Services:** `ProjectService`, `TimeTrackingService`.
- **Accounting Impact:** Tags GL/operational lines for reporting; optional WIP/unbilled time tracking.
- **Permissions:** `project:view`, `project:manage`, `time:log`, `time:approve`.

## 19. Multi-Currency (`multi-currency`)
- **Purpose:** Foreign-currency transactions, exchange rates, and FX gain/loss accounting.
- **Main Features:** Currency catalog, Exchange Rate history & manual override, Realized FX Gain/Loss on settlement, Unrealized FX Revaluation.
- **Core Entities:** `Currency`, `ExchangeRate`, `FxRevaluationRun`.
- **Responsibilities:** Convert transaction amounts to base currency; compute realized/unrealized FX deltas.
- **Dependencies:** `tenancy`, `coa`, `ledger`.
- **Required Services:** `ExchangeRateService`, `FxRevaluationService`.
- **Accounting Impact:** Stores dual-currency amounts on `JournalLine`; posts Realized/Unrealized FX Gain/Loss.
- **Permissions:** `currency:view`, `currency:manage`, `currency:revalue`.

## 20. Multi-Company Consolidation (`consolidation`) — *P3 Deferred Scope*
- **Purpose:** Consolidated financial reporting across multiple Companies within an Organization.
- **Main Features:** Account mapping across companies, Intercompany elimination rules, Consolidated P&L & Balance Sheet.
- **Core Entities:** `ConsolidationGroup`, `CoaMapping`, `EliminationRule`.
- **Responsibilities:** Aggregate posted GL balances across selected Companies using closing/average FX rates.
- **Dependencies:** `tenancy`, `reporting`, `multi-currency`.
- **Required Services:** `ConsolidationService`.
- **Accounting Impact:** Read-only virtual consolidation layer (does not mutate underlying company ledgers).
- **Permissions:** `org:consolidate`.

## 21. Workflow Automation (`automation`)
- **Purpose:** Deterministic, rule-based operational workflows (zero AI).
- **Main Features:** Approval routing thresholds (e.g., Bill > \$5,000 requires Controller approval), scheduled overdue invoice reminders, recurring job orchestration.
- **Core Entities:** `WorkflowRule`, `ApprovalRequest`, `JobExecutionLog`.
- **Responsibilities:** Evaluate deterministic condition trees; dispatch BullMQ jobs.
- **Dependencies:** `tenancy`, `notifications`, `sales`, `purchases`.
- **Required Services:** `WorkflowEngine`, `ApprovalService`.
- **Accounting Impact:** Gates transition from `DRAFT/AWAITING_APPROVAL` to `POSTED`.
- **Permissions:** `workflow:view`, `workflow:manage`, `approval:act`.

## 22. Document Management (`documents`)
- **Purpose:** Manage file attachments and generated PDFs using **Neon Object Storage**.
- **Main Features:** Presigned uploads/downloads, Invoice/Quote/Report PDF generation, entity attachment linking.
- **Core Entities:** `Document`, `DocumentLink`.
- **Responsibilities:** Enforce MIME/size validation, tenant-prefixed object keys, and RBAC-gated presigned URLs.
- **Dependencies:** `tenancy`, `identity`.
- **Required Services:** `DocumentStorageService`, `PdfGenerationService`.
- **Accounting Impact:** None (provides immutable audit evidence for transactions).
- **Permissions:** `document:view`, `document:upload`, `document:delete`.

## 23. Notifications (`notifications`)
- **Purpose:** In-app and email notifications for deterministic system events.
- **Main Features:** Overdue alerts, approval requests, failed import/job alerts, scheduled report delivery.
- **Core Entities:** `Notification`, `NotificationPreference`.
- **Responsibilities:** Render and deliver alerts via BullMQ without blocking user requests.
- **Dependencies:** `identity`, `tenancy`.
- **Required Services:** `NotificationService`.
- **Accounting Impact:** None.
- **Permissions:** Authenticated user (own notifications).

## 24. Subscription and SaaS Administration (`billing`) — *P3*
- **Purpose:** Manage SaaS organization plans, usage metrics, and feature entitlements.
- **Main Features:** Plan catalog, Organization subscription state, usage metering (storage GB, company count).
- **Core Entities:** `Plan`, `OrganizationSubscription`.
- **Responsibilities:** Enforce organization-level limits if configured; avoid artificial accounting feature cripples.
- **Dependencies:** `tenancy`.
- **Required Services:** `SubscriptionService`.
- **Accounting Impact:** None (platform SaaS billing).
- **Permissions:** `org:billing`.

## 25. Integrations and API Management (`integrations`) — *P3*
- **Purpose:** External REST API keys, signed outbound webhooks, and bank-feed/payment connectors.
- **Main Features:** Scoped API keys, Webhook subscriptions & retry logs, Connector credentials.
- **Core Entities:** `ApiKey`, `WebhookEndpoint`, `WebhookDelivery`.
- **Responsibilities:** Dispatch signed events with exponential backoff via BullMQ.
- **Dependencies:** `tenancy`, `automation`.
- **Required Services:** `ApiKeyService`, `WebhookDispatcher`.
- **Accounting Impact:** None directly (external consumers call domain services).
- **Permissions:** `integrations:manage`.
