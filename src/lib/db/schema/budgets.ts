import {
  boolean,
  date,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { accounts } from "./accounting";
import { user } from "./auth";
import { companies } from "./tenancy";

export const BUDGET_STATUSES = [
  "DRAFT",
  "SUBMITTED",
  "APPROVED",
  "PUBLISHED",
  "REJECTED",
  "ARCHIVED",
] as const;
export type BudgetStatus = (typeof BUDGET_STATUSES)[number];

export const BUDGET_SCENARIOS = [
  "ORIGINAL",
  "REVISED",
  "FORECAST",
  "OPTIMISTIC",
  "CONSERVATIVE",
] as const;
export type BudgetScenario = (typeof BUDGET_SCENARIOS)[number];

export const BUDGET_TYPES = ["OPERATING", "CAPITAL", "DEPARTMENTAL"] as const;
export type BudgetType = (typeof BUDGET_TYPES)[number];

export const BUDGET_CONTROL_MODES = ["INFORMATIONAL", "WARNING", "CRITICAL", "BLOCKING"] as const;
export type BudgetControlMode = (typeof BUDGET_CONTROL_MODES)[number];

export const budgetSettings = pgTable(
  "budget_settings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    defaultFrequency: text("default_frequency").notNull().default("MONTHLY"), // MONTHLY | ANNUAL
    warningThresholdPercent: numeric("warning_threshold_percent", { precision: 7, scale: 4 })
      .notNull()
      .default("80.0000"),
    criticalThresholdPercent: numeric("critical_threshold_percent", { precision: 7, scale: 4 })
      .notNull()
      .default("95.0000"),
    controlMode: text("control_mode").notNull().default("WARNING"),
    requireApproval: boolean("require_approval").notNull().default(true),
    allowSelfApproval: boolean("allow_self_approval").notNull().default(false),
    budgetPrefix: text("budget_prefix").notNull().default("BUD-"),
    nextBudgetNumber: integer("next_budget_number").notNull().default(1),
    updatedByUserId: text("updated_by_user_id").references(() => user.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("budget_settings_company_idx").on(t.companyId)]
);

export const budgets = pgTable(
  "budgets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    budgetCode: text("budget_code").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    fiscalYear: integer("fiscal_year").notNull(),
    startDate: date("start_date").notNull(),
    endDate: date("end_date").notNull(),
    budgetType: text("budget_type").notNull().default("OPERATING"),
    scenario: text("scenario").notNull().default("ORIGINAL"),
    versionNumber: integer("version_number").notNull().default(1),
    parentBudgetId: uuid("parent_budget_id"),
    status: text("status").notNull().default("DRAFT"),
    currencyCode: text("currency_code").notNull().default("USD"),
    totalBudgetAmount: numeric("total_budget_amount", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    revisionReason: text("revision_reason"),
    rejectionReason: text("rejection_reason"),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    submittedByUserId: text("submitted_by_user_id").references(() => user.id, { onDelete: "set null" }),
    submittedAt: timestamp("submitted_at"),
    approvedByUserId: text("approved_by_user_id").references(() => user.id, { onDelete: "set null" }),
    approvedAt: timestamp("approved_at"),
    publishedByUserId: text("published_by_user_id").references(() => user.id, { onDelete: "set null" }),
    publishedAt: timestamp("published_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("budgets_company_code_idx").on(t.companyId, t.budgetCode),
    index("budgets_company_fy_status_idx").on(t.companyId, t.fiscalYear, t.status),
  ]
);

export const budgetLines = pgTable(
  "budget_lines",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    budgetId: uuid("budget_id")
      .notNull()
      .references(() => budgets.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "restrict" }),
    periodKey: text("period_key").notNull(), // YYYY-MM
    department: text("department").notNull().default(""),
    budgetAmount: numeric("budget_amount", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    allocationMethod: text("allocation_method").notNull().default("MANUAL"), // MANUAL | EQUAL | PERCENTAGE | SEASONAL | HISTORICAL
    description: text("description"),
    notes: text("notes"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("budget_lines_unique_dim_idx").on(t.budgetId, t.accountId, t.periodKey, t.department),
    index("budget_lines_company_account_period_idx").on(t.companyId, t.accountId, t.periodKey),
  ]
);

export const budgetControlOverrides = pgTable(
  "budget_control_overrides",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    budgetId: uuid("budget_id")
      .notNull()
      .references(() => budgets.id, { onDelete: "restrict" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "restrict" }),
    periodKey: text("period_key").notNull(),
    sourceType: text("source_type").notNull(), // SUPPLIER_BILL | MANUAL_JOURNAL
    sourceId: uuid("source_id").notNull(),
    requestedAmount: numeric("requested_amount", { precision: 19, scale: 4 }).notNull(),
    projectedUtilizationPercent: numeric("projected_utilization_percent", { precision: 9, scale: 4 }).notNull(),
    reason: text("reason").notNull(),
    overriddenByUserId: text("overridden_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("budget_control_overrides_company_idx").on(t.companyId, t.budgetId)]
);
