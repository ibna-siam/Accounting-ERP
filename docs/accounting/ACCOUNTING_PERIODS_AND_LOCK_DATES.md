# Accounting Periods & Two-Tier Lock Dates

- **Schema:** `accounting_settings` & `accounting_periods` ([accounting.ts](file:///d:/Project/Accounting%20ERP/src/lib/db/schema/accounting.ts)).
- **Service:** [periods-service.ts](file:///d:/Project/Accounting%20ERP/src/server/accounting/periods-service.ts).
- **Two-Tier Lock Dates:**
  1. `generalLockDate`: blocks standard users; allows users with `accounting_periods.manage` or `accounting_periods.reopen`.
  2. `adminLockDate`: blocks **all** users including administrators.
- **Periods:** Generate 12 monthly periods per fiscal year, close (`accounting_periods.close`), and reopen (`accounting_periods.reopen`) with audit logging.
