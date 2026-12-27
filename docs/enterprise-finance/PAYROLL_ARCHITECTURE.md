# Payroll Architecture (Workstream A)

Reuses Phase 18 `employee_expense_profiles` directly (zero duplicate employee entity). Supports login and non-login employees, configurable payroll components (`EARNING`, `ALLOWANCE`, `DEDUCTION`, `TAX_WITHHOLDING`, `EMPLOYER_CONTRIBUTION`), effective-dated `employee_compensation`, sequential `payroll_runs`, and per-employee `payroll_payslips`.

All statutory rates are company-configured (zero hardcoded jurisdiction rules). Calculated payroll is explicitly distinguished from legally verified or government-filed payroll.
