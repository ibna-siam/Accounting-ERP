import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { accounts, journalEntries } from "./accounting";
import { user } from "./auth";
import { contacts } from "./contacts";
import { employeeExpenseProfiles } from "./expenses";
import { companies, organizations } from "./tenancy";

// ---------------------------------------------------------------------------
// WORKSTREAM A: PAYROLL & EMPLOYEE FINANCIAL MANAGEMENT
// Reuses Phase 18 employee_expense_profiles (zero duplicate employee entity).
// ---------------------------------------------------------------------------

export const PAYROLL_FREQUENCIES = ["WEEKLY", "BIWEEKLY", "SEMI_MONTHLY", "MONTHLY"] as const;
export type PayrollFrequency = (typeof PAYROLL_FREQUENCIES)[number];

export const PAYROLL_COMPONENT_TYPES = [
  "EARNING",
  "ALLOWANCE",
  "DEDUCTION",
  "TAX_WITHHOLDING",
  "EMPLOYER_CONTRIBUTION",
] as const;
export type PayrollComponentType = (typeof PAYROLL_COMPONENT_TYPES)[number];

export const PAYROLL_RUN_STATUSES = [
  "DRAFT",
  "CALCULATED",
  "APPROVED",
  "FINALIZED",
  "PAID",
  "REVERSED",
  "CANCELLED",
] as const;
export type PayrollRunStatus = (typeof PAYROLL_RUN_STATUSES)[number];

export const payrollSettings = pgTable(
  "payroll_settings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    runPrefix: text("run_prefix").notNull().default("PAY-"),
    nextRunNumber: integer("next_run_number").notNull().default(1),
    defaultFrequency: text("default_frequency").notNull().default("MONTHLY"),
    salaryExpenseAccountId: uuid("salary_expense_account_id").references(() => accounts.id, {
      onDelete: "set null",
    }),
    salaryPayableAccountId: uuid("salary_payable_account_id").references(() => accounts.id, {
      onDelete: "set null",
    }),
    taxPayableAccountId: uuid("tax_payable_account_id").references(() => accounts.id, {
      onDelete: "set null",
    }),
    employerContributionExpenseAccountId: uuid(
      "employer_contribution_expense_account_id"
    ).references(() => accounts.id, { onDelete: "set null" }),
    employerContributionPayableAccountId: uuid(
      "employer_contribution_payable_account_id"
    ).references(() => accounts.id, { onDelete: "set null" }),
    allowSelfApproval: boolean("allow_self_approval").notNull().default(false),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("payroll_settings_company_uidx").on(t.companyId)]
);

export const payrollComponents = pgTable(
  "payroll_components",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    componentType: text("component_type").notNull(), // EARNING | ALLOWANCE | DEDUCTION | TAX_WITHHOLDING | EMPLOYER_CONTRIBUTION
    calculationMode: text("calculation_mode").notNull().default("FIXED"), // FIXED | PERCENT_OF_BASIC
    defaultValue: numeric("default_value", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    glAccountId: uuid("gl_account_id").references(() => accounts.id, { onDelete: "set null" }),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("payroll_components_company_code_uidx").on(t.companyId, t.code)]
);

export const employeeCompensation = pgTable(
  "employee_compensation",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    employeeProfileId: uuid("employee_profile_id")
      .notNull()
      .references(() => employeeExpenseProfiles.id, { onDelete: "restrict" }),
    effectiveFrom: date("effective_from").notNull(),
    effectiveTo: date("effective_to"),
    payFrequency: text("pay_frequency").notNull().default("MONTHLY"),
    currencyCode: text("currency_code").notNull().default("USD"),
    basicSalary: numeric("basic_salary", { precision: 19, scale: 4 }).notNull(),
    allowancesAmount: numeric("allowances_amount", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    deductionsAmount: numeric("deductions_amount", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    taxWithholdingPercent: numeric("tax_withholding_percent", { precision: 7, scale: 4 })
      .notNull()
      .default("0.0000"),
    employerContributionPercent: numeric("employer_contribution_percent", {
      precision: 7,
      scale: 4,
    })
      .notNull()
      .default("0.0000"),
    paymentMethod: text("payment_method").notNull().default("BANK_TRANSFER"),
    isActive: boolean("is_active").notNull().default(true),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("employee_comp_company_emp_idx").on(t.companyId, t.employeeProfileId),
    index("employee_comp_eff_idx").on(t.companyId, t.effectiveFrom),
  ]
);

export const payrollRuns = pgTable(
  "payroll_runs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    runNumber: text("run_number").notNull(),
    periodKey: text("period_key").notNull(), // e.g., 2026-12
    periodStart: date("period_start").notNull(),
    periodEnd: date("period_end").notNull(),
    payDate: date("pay_date").notNull(),
    currencyCode: text("currency_code").notNull().default("USD"),
    totalGross: numeric("total_gross", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    totalDeductions: numeric("total_deductions", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    totalTaxWithheld: numeric("total_tax_withheld", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    totalNetPay: numeric("total_net_pay", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    totalEmployerContributions: numeric("total_employer_contributions", {
      precision: 19,
      scale: 4,
    })
      .notNull()
      .default("0.0000"),
    employeeCount: integer("employee_count").notNull().default(0),
    status: text("status").notNull().default("DRAFT"),
    journalEntryId: uuid("journal_entry_id").references(() => journalEntries.id, {
      onDelete: "restrict",
    }),
    paymentJournalEntryId: uuid("payment_journal_entry_id").references(() => journalEntries.id, {
      onDelete: "restrict",
    }),
    reversalJournalEntryId: uuid("reversal_journal_entry_id").references(() => journalEntries.id, {
      onDelete: "restrict",
    }),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    approvedByUserId: text("approved_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    finalizedByUserId: text("finalized_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    finalizedAt: timestamp("finalized_at"),
    idempotencyKey: text("idempotency_key"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("payroll_runs_company_num_uidx").on(t.companyId, t.runNumber),
    uniqueIndex("payroll_runs_company_period_uidx").on(t.companyId, t.periodKey),
    index("payroll_runs_company_status_idx").on(t.companyId, t.status),
  ]
);

export const payrollPayslips = pgTable(
  "payroll_payslips",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    payrollRunId: uuid("payroll_run_id")
      .notNull()
      .references(() => payrollRuns.id, { onDelete: "cascade" }),
    employeeProfileId: uuid("employee_profile_id")
      .notNull()
      .references(() => employeeExpenseProfiles.id, { onDelete: "restrict" }),
    basicSalary: numeric("basic_salary", { precision: 19, scale: 4 }).notNull(),
    allowancesAmount: numeric("allowances_amount", { precision: 19, scale: 4 }).notNull(),
    grossPay: numeric("gross_pay", { precision: 19, scale: 4 }).notNull(),
    deductionsAmount: numeric("deductions_amount", { precision: 19, scale: 4 }).notNull(),
    taxWithheld: numeric("tax_withheld", { precision: 19, scale: 4 }).notNull(),
    netPay: numeric("net_pay", { precision: 19, scale: 4 }).notNull(),
    employerContribution: numeric("employer_contribution", { precision: 19, scale: 4 }).notNull(),
    breakdown: jsonb("breakdown").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("payroll_payslips_run_emp_uidx").on(t.payrollRunId, t.employeeProfileId),
  ]
);

// ---------------------------------------------------------------------------
// WORKSTREAM B: MULTI-CURRENCY & FOREIGN EXCHANGE
// ---------------------------------------------------------------------------

export const EXCHANGE_RATE_TYPES = [
  "SPOT",
  "TRANSACTION",
  "CLOSING",
  "AVERAGE",
  "CUSTOM",
] as const;
export type ExchangeRateType = (typeof EXCHANGE_RATE_TYPES)[number];

export const currencies = pgTable(
  "currencies",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    code: text("code").notNull(), // ISO 4217 e.g. USD, EUR, GBP
    name: text("name").notNull(),
    symbol: text("symbol").notNull().default("$"),
    decimalPlaces: integer("decimal_places").notNull().default(2),
    isBaseCurrency: boolean("is_base_currency").notNull().default(false),
    isFunctionalCurrency: boolean("is_functional_currency").notNull().default(false),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("currencies_company_code_uidx").on(t.companyId, t.code)]
);

export const exchangeRates = pgTable(
  "exchange_rates",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    fromCurrency: text("from_currency").notNull(),
    toCurrency: text("to_currency").notNull(),
    rateType: text("rate_type").notNull().default("SPOT"),
    rate: numeric("rate", { precision: 20, scale: 8 }).notNull(),
    effectiveDate: date("effective_date").notNull(),
    source: text("source").notNull().default("MANUAL"),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("exchange_rates_company_pair_type_date_uidx").on(
      t.companyId,
      t.fromCurrency,
      t.toCurrency,
      t.rateType,
      t.effectiveDate
    ),
    index("exchange_rates_lookup_idx").on(t.companyId, t.fromCurrency, t.toCurrency, t.effectiveDate),
  ]
);

export const fxRevaluations = pgTable(
  "fx_revaluations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    revaluationKey: text("revaluation_key").notNull(),
    periodEndDate: date("period_end_date").notNull(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "restrict" }),
    foreignCurrency: text("foreign_currency").notNull(),
    functionalCurrency: text("functional_currency").notNull(),
    foreignBalance: numeric("foreign_balance", { precision: 19, scale: 4 }).notNull(),
    carryingFunctionalAmount: numeric("carrying_functional_amount", {
      precision: 19,
      scale: 4,
    }).notNull(),
    closingRate: numeric("closing_rate", { precision: 20, scale: 8 }).notNull(),
    revaluedFunctionalAmount: numeric("revalued_functional_amount", {
      precision: 19,
      scale: 4,
    }).notNull(),
    unrealizedGainLoss: numeric("unrealized_gain_loss", { precision: 19, scale: 4 }).notNull(),
    journalEntryId: uuid("journal_entry_id").references(() => journalEntries.id, {
      onDelete: "restrict",
    }),
    status: text("status").notNull().default("POSTED"),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("fx_revaluations_company_key_uidx").on(t.companyId, t.revaluationKey),
    index("fx_revaluations_company_date_idx").on(t.companyId, t.periodEndDate),
  ]
);

// ---------------------------------------------------------------------------
// WORKSTREAM C: PROJECT ACCOUNTING, TIME TRACKING & JOB COSTING
// ---------------------------------------------------------------------------

export const PROJECT_STATUSES = [
  "PLANNING",
  "ACTIVE",
  "ON_HOLD",
  "COMPLETED",
  "CANCELLED",
] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const PROJECT_BILLING_METHODS = [
  "FIXED_PRICE",
  "TIME_AND_MATERIAL",
  "MILESTONE",
  "INTERNAL",
] as const;
export type ProjectBillingMethod = (typeof PROJECT_BILLING_METHODS)[number];

export const projects = pgTable(
  "projects",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    customerContactId: uuid("customer_contact_id").references(() => contacts.id, {
      onDelete: "set null",
    }),
    managerUserId: text("manager_user_id").references(() => user.id, { onDelete: "set null" }),
    costCenterCode: text("cost_center_code"),
    billingMethod: text("billing_method").notNull().default("TIME_AND_MATERIAL"),
    startDate: date("start_date").notNull(),
    endDate: date("end_date"),
    budgetAmount: numeric("budget_amount", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    estimatedCost: numeric("estimated_cost", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    currencyCode: text("currency_code").notNull().default("USD"),
    status: text("status").notNull().default("ACTIVE"),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("projects_company_code_uidx").on(t.companyId, t.code),
    index("projects_company_status_idx").on(t.companyId, t.status),
  ]
);

export const projectTasks = pgTable(
  "project_tasks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    isBillable: boolean("is_billable").notNull().default(true),
    hourlyBillingRate: numeric("hourly_billing_rate", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    estimatedHours: numeric("estimated_hours", { precision: 10, scale: 2 })
      .notNull()
      .default("0.00"),
    status: text("status").notNull().default("OPEN"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("project_tasks_project_code_uidx").on(t.projectId, t.code)]
);

export const projectTimesheets = pgTable(
  "project_timesheets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    taskId: uuid("task_id").references(() => projectTasks.id, { onDelete: "set null" }),
    employeeProfileId: uuid("employee_profile_id")
      .notNull()
      .references(() => employeeExpenseProfiles.id, { onDelete: "restrict" }),
    workDate: date("work_date").notNull(),
    hours: numeric("hours", { precision: 10, scale: 2 }).notNull(),
    isBillable: boolean("is_billable").notNull().default(true),
    billingRate: numeric("billing_rate", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    costRate: numeric("cost_rate", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    billableAmount: numeric("billable_amount", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    laborCostAmount: numeric("labor_cost_amount", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    notes: text("notes"),
    status: text("status").notNull().default("DRAFT"), // DRAFT | SUBMITTED | APPROVED | REJECTED | BILLED
    approvedByUserId: text("approved_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("project_timesheets_project_idx").on(t.projectId),
    index("project_timesheets_company_status_idx").on(t.companyId, t.status),
  ]
);

export const projectCostEntries = pgTable(
  "project_cost_entries",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    costType: text("cost_type").notNull(), // DIRECT_LABOR | DIRECT_MATERIAL | DIRECT_EXPENSE | OVERHEAD | REVENUE
    sourceType: text("source_type").notNull(), // TIMESHEET | SUPPLIER_BILL | EXPENSE_CLAIM | INVENTORY | INVOICE | MANUAL
    sourceId: text("source_id"),
    entryDate: date("entry_date").notNull(),
    description: text("description").notNull(),
    amount: numeric("amount", { precision: 19, scale: 4 }).notNull(),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("project_cost_entries_project_idx").on(t.projectId)]
);

// ---------------------------------------------------------------------------
// WORKSTREAM D: RECURRING TRANSACTIONS & ADVANCED AUTOMATION
// ---------------------------------------------------------------------------

export const RECURRENCE_FREQUENCIES = [
  "DAILY",
  "WEEKLY",
  "MONTHLY",
  "QUARTERLY",
  "YEARLY",
] as const;
export type RecurrenceFrequency = (typeof RECURRENCE_FREQUENCIES)[number];

export const recurringSchedules = pgTable(
  "recurring_schedules",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    transactionType: text("transaction_type").notNull(), // INVOICE | SUPPLIER_BILL | EXPENSE_CLAIM | JOURNAL_ENTRY
    frequency: text("frequency").notNull().default("MONTHLY"),
    intervalCount: integer("interval_count").notNull().default(1),
    startDate: date("start_date").notNull(),
    endDate: date("end_date"),
    nextRunDate: date("next_run_date").notNull(),
    lastRunDate: date("last_run_date"),
    maxRetries: integer("max_retries").notNull().default(3),
    templatePayload: jsonb("template_payload").$type<Record<string, unknown>>().notNull().default({}),
    status: text("status").notNull().default("ACTIVE"), // ACTIVE | PAUSED | COMPLETED | CANCELLED
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    index("recurring_schedules_company_status_idx").on(t.companyId, t.status),
    index("recurring_schedules_next_run_idx").on(t.companyId, t.nextRunDate),
  ]
);

export const recurringExecutionLogs = pgTable(
  "recurring_execution_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    scheduleId: uuid("schedule_id")
      .notNull()
      .references(() => recurringSchedules.id, { onDelete: "cascade" }),
    runDate: date("run_date").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    status: text("status").notNull(), // SUCCEEDED | FAILED | SKIPPED
    generatedResourceType: text("generated_resource_type"),
    generatedResourceId: text("generated_resource_id"),
    attemptCount: integer("attempt_count").notNull().default(1),
    errorMessage: text("error_message"),
    executedAt: timestamp("executed_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("recurring_exec_company_idem_uidx").on(t.companyId, t.idempotencyKey),
    index("recurring_exec_schedule_idx").on(t.scheduleId),
  ]
);

export const automationRules = pgTable(
  "automation_rules",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    triggerType: text("trigger_type").notNull(), // OVERDUE_INVOICE | PAYMENT_DUE | BUDGET_THRESHOLD | RECONCILIATION_DUE | PERIOD_CLOSE
    conditionConfig: jsonb("condition_config").$type<Record<string, unknown>>().notNull().default({}),
    actionType: text("action_type").notNull().default("NOTIFY"), // NOTIFY | FLAG | ESCALATE
    isActive: boolean("is_active").notNull().default(true),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("automation_rules_company_active_idx").on(t.companyId, t.isActive)]
);

// ---------------------------------------------------------------------------
// WORKSTREAM E: MULTI-COMPANY CONSOLIDATION & INTERCOMPANY ACCOUNTING
// ---------------------------------------------------------------------------

export const consolidationGroups = pgTable(
  "consolidation_groups",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    reportingCurrency: text("reporting_currency").notNull().default("USD"),
    parentCompanyId: uuid("parent_company_id").references(() => companies.id, {
      onDelete: "set null",
    }),
    isActive: boolean("is_active").notNull().default(true),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("consolidation_groups_org_code_uidx").on(t.organizationId, t.code)]
);

export const consolidationGroupMembers = pgTable(
  "consolidation_group_members",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => consolidationGroups.id, { onDelete: "cascade" }),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    ownershipPercent: numeric("ownership_percent", { precision: 7, scale: 4 })
      .notNull()
      .default("100.0000"),
    translationMethod: text("translation_method").notNull().default("CLOSING_AND_AVERAGE"),
    isIncluded: boolean("is_included").notNull().default(true),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("consolidation_members_group_comp_uidx").on(t.groupId, t.companyId)]
);

export const intercompanyTransactions = pgTable(
  "intercompany_transactions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    groupId: uuid("group_id").references(() => consolidationGroups.id, { onDelete: "set null" }),
    referenceNumber: text("reference_number").notNull(),
    fromCompanyId: uuid("from_company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    toCompanyId: uuid("to_company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    transactionType: text("transaction_type").notNull(), // INVOICE_BILL | LOAN | TRANSFER | JOURNAL
    transactionDate: date("transaction_date").notNull(),
    currencyCode: text("currency_code").notNull().default("USD"),
    amount: numeric("amount", { precision: 19, scale: 4 }).notNull(),
    description: text("description").notNull(),
    status: text("status").notNull().default("DRAFT"), // DRAFT | APPROVED | ELIMINATED | REJECTED
    approvedByUserId: text("approved_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("intercompany_tx_org_ref_uidx").on(t.organizationId, t.referenceNumber),
    index("intercompany_tx_org_status_idx").on(t.organizationId, t.status),
  ]
);

export const consolidationEliminations = pgTable(
  "consolidation_eliminations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    groupId: uuid("group_id")
      .notNull()
      .references(() => consolidationGroups.id, { onDelete: "cascade" }),
    periodKey: text("period_key").notNull(),
    eliminationType: text("elimination_type").notNull(), // IC_AR_AP | IC_REVENUE_EXPENSE | TRANSLATION_RESERVE
    accountCategory: text("account_category").notNull(), // ASSET | LIABILITY | EQUITY | INCOME | EXPENSE
    amount: numeric("amount", { precision: 19, scale: 4 }).notNull(),
    description: text("description").notNull(),
    sourceIntercompanyId: uuid("source_intercompany_id").references(
      () => intercompanyTransactions.id,
      { onDelete: "set null" }
    ),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("consolidation_elim_group_period_idx").on(t.groupId, t.periodKey)]
);

// ---------------------------------------------------------------------------
// WORKSTREAM F: COMPLIANCE CHECKLISTS & RETENTION POLICIES
// Reuses existing audit_logs table for full immutable audit trail.
// ---------------------------------------------------------------------------

export const complianceChecklists = pgTable(
  "compliance_checklists",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    periodKey: text("period_key").notNull(),
    itemCode: text("item_code").notNull(),
    title: text("title").notNull(),
    category: text("category").notNull().default("PERIOD_CLOSE"), // PERIOD_CLOSE | TAX | PAYROLL | AUDIT
    status: text("status").notNull().default("PENDING"), // PENDING | COMPLETE | NOT_APPLICABLE
    evidenceReference: text("evidence_reference"),
    completedByUserId: text("completed_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    completedAt: timestamp("completed_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("compliance_checklists_comp_period_code_uidx").on(
      t.companyId,
      t.periodKey,
      t.itemCode
    ),
  ]
);

export const retentionPolicies = pgTable(
  "retention_policies",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    documentType: text("document_type").notNull(),
    retentionYears: integer("retention_years").notNull().default(7),
    notes: text("notes"),
    updatedByUserId: text("updated_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("retention_policies_comp_doctype_uidx").on(t.companyId, t.documentType)]
);
