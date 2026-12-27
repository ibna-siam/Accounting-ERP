# End-to-End & Regression Test Results

- **Automated Vitest Suite:** 18 test files covering Auth/RBAC/Tenancy, Infrastructure, Accounting Core, Contacts, Sales, Purchases/Payments, Banking, Financial Reporting, Fixed Assets, Budgets, Inventory, Procurement, Sales Orders, Sales Returns, Tax, Expenses, Enterprise Finance (Phase 19), and Phase 20 Audit/Webhooks/Localization.
- **Critical Auth Journeys Verified at Code/Config Level:** Trusted origin matching (`localhost:3000` & `127.0.0.1:3000`), adapter scoping, password confirmation, safe redirects, session listing/revocation, and email fallback safety.
- **Note on Live Browser Email Delivery:** Password reset email delivery via Resend requires manual `RESEND_API_KEY` + `EMAIL_FROM` credentials in `.env.local` / Vercel.
