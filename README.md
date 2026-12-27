# Meridian ERP — Cloud Accounting & Financial Management

Production-oriented, multi-tenant, double-entry **Cloud Accounting ERP** built with Next.js App Router, TypeScript, Neon PostgreSQL, Drizzle ORM, Better Auth, Upstash Redis, and Neon Object Storage.

**Live Production URL:** https://accounting-erp-meridian.vercel.app  
**Repository:** https://github.com/ibna-siam/Accounting-ERP

---

## Does It Require a Separate Backend Host?

**No.** The entire application runs cleanly on **Vercel** alone:
- All **114 API routes** (`/api/*`), **Better Auth** (`/api/auth/*`), **PDF generation**, and **Drizzle ORM** database queries run as serverless functions inside the Next.js App Router deployment.
- **Neon PostgreSQL** hosts the database (`141` tables, `15` applied migrations `0000`–`0014`).
- **Neon Object Storage** stores documents and generated PDFs.
- **Upstash Redis** handles serverless REST caching/rate limiting.

A separate host (such as Railway or Render) is **only optional** if you later decide to run a dedicated, always-on **BullMQ** worker process for long-running asynchronous background jobs.

---

## Key Modules
- **Authentication & Multi-Tenancy:** Better Auth, Organization → Company hierarchy, strict RBAC (`organization_owner`, `company_admin`, `accountant`, `sales_manager`, `auditor`, etc.), company switcher (`/select-company`), session management (`/account`).
- **Accounting Core:** Hierarchical Chart of Accounts, immutable double-entry Journal Entries, `AccountingPostingService`, General Ledger, accounting periods & lock dates.
- **Contacts, Sales & AR:** Unified customers/suppliers, estimates, invoices, credit notes, customer receipts, payment allocations, AR aging, sales orders, fulfillment, customer returns & refunds.
- **Purchases & AP:** Supplier bills, credit notes, supplier payments, payment allocations, AP aging, purchase requisitions, POs, goods receipts, three-way matching.
- **Banking & Cash Management:** Bank/cash accounts, CSV statement imports, deterministic matching, bank transfers, reconciliation sessions.
- **Financial Reporting:** Trial Balance, Profit & Loss, Balance Sheet, Cash Flow, Management Ratios, Advanced & Compliance reports, CSV/PDF exports.
- **Inventory & Fixed Assets:** Multi-warehouse inventory, FIFO / weighted-average costing, transfers, stock counts, asset categories, depreciation runs, disposals.
- **Budgets, Tax & Expenses:** Published budgets & variance controls, VAT/GST/withholding tax jurisdictions & returns, employee expense claims, advances & reimbursements.
- **Enterprise Finance:** Payroll runs & payslips, multi-currency & FX revaluation, project accounting & job costing, recurring automation rules, multi-company consolidation.

*(100% deterministic accounting engine — no AI/LLM dependencies.)*

---

## Tech Stack
- **Framework:** Next.js 16 (App Router / Turbopack), React 19, TypeScript
- **Styling:** Tailwind CSS v4, CSS design tokens (`src/styles/tokens.css`), `Inter` & `JetBrains Mono`, Light & Dark themes
- **Database:** Neon PostgreSQL + Drizzle ORM + Drizzle Kit
- **Auth:** Better Auth + Drizzle adapter + RBAC guards
- **Precision & Docs:** `decimal.js` (`NUMERIC(19,4)` money, `NUMERIC(20,8)` FX/costs), `pdf-lib`
- **State & Charts:** Zustand, Recharts, Lucide icons
- **Storage & Cache:** Neon Object Storage (S3-compatible), Upstash Redis, BullMQ (optional worker)
- **Testing:** Vitest (`18` test files, `114` tests)

---

## Local Development

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env.local` and configure:
- `APP_URL` and `BETTER_AUTH_URL` (e.g. `http://127.0.0.1:3000`)
- `BETTER_AUTH_SECRET` (32+ random characters)
- `DATABASE_URL` and `DATABASE_URL_UNPOOLED` (Neon PostgreSQL)
- `NEON_STORAGE_ENDPOINT`, `NEON_STORAGE_REGION`, `NEON_STORAGE_BUCKET`, `NEON_STORAGE_ACCESS_KEY_ID`, `NEON_STORAGE_SECRET_ACCESS_KEY`
- `REDIS_URL`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`
- *(Optional)* `RESEND_API_KEY`, `EMAIL_FROM` for transactional password-reset/verification emails

### 3. Run Database Migrations
```bash
npm run db:migrate
```

### 4. Start Dev Server
```bash
npm run dev
```
Open `http://127.0.0.1:3000` (unauthenticated visitors are redirected to `/login`; create an account at `/register`).

---

## Verification Commands
```bash
npm run typecheck   # TypeScript strict check
npm test            # Vitest unit & regression suite
npm run build       # Production Next.js build
```

---

## Documentation
Detailed phase specifications, architecture diagrams, and completion reports live under [`docs/`](./docs/).
