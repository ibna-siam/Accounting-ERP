import { sql } from "drizzle-orm";
import {
  boolean,
  char,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth";
import { companies } from "./tenancy";

export const ACCOUNT_CATEGORIES = ["ASSET", "LIABILITY", "EQUITY", "INCOME", "EXPENSE"] as const;
export type AccountCategory = (typeof ACCOUNT_CATEGORIES)[number];

export const NORMAL_BALANCES = ["DEBIT", "CREDIT"] as const;
export type NormalBalance = (typeof NORMAL_BALANCES)[number];

export const accounts = pgTable(
  "accounts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    category: text("category").notNull(), // ASSET | LIABILITY | EQUITY | INCOME | EXPENSE
    subtype: text("subtype").notNull(),
    parentAccountId: uuid("parent_account_id"),
    isPostable: boolean("is_postable").notNull().default(true),
    isSystem: boolean("is_system").notNull().default(false),
    systemCode: text("system_code"),
    normalBalance: text("normal_balance").notNull(), // DEBIT | CREDIT
    cashFlowCategory: text("cash_flow_category"), // OPERATING | INVESTING | FINANCING | NONE
    description: text("description"),
    status: text("status").notNull().default("ACTIVE"), // ACTIVE | INACTIVE | ARCHIVED
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("accounts_company_code_uidx").on(table.companyId, table.code),
    uniqueIndex("accounts_company_system_code_uidx").on(table.companyId, table.systemCode),
    index("accounts_company_category_idx").on(table.companyId, table.category),
    index("accounts_company_status_idx").on(table.companyId, table.status),
    index("accounts_parent_idx").on(table.parentAccountId),
  ]
);

export const accountingSettings = pgTable(
  "accounting_settings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    fiscalYearStartMonth: smallint("fiscal_year_start_month").notNull().default(1),
    generalLockDate: date("general_lock_date"),
    adminLockDate: date("admin_lock_date"),
    timezone: text("timezone").notNull().default("UTC"),
    openingBalancePosted: boolean("opening_balance_posted").notNull().default(false),
    updatedByUserId: text("updated_by_user_id").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("accounting_settings_company_uidx").on(table.companyId),
    check("accounting_settings_fy_month_chk", sql`${table.fiscalYearStartMonth} BETWEEN 1 AND 12`),
  ]
);

export const accountingPeriods = pgTable(
  "accounting_periods",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    fiscalYear: integer("fiscal_year").notNull(),
    periodStart: date("period_start").notNull(),
    periodEnd: date("period_end").notNull(),
    status: text("status").notNull().default("OPEN"), // OPEN | CLOSED | LOCKED
    closedByUserId: text("closed_by_user_id").references(() => user.id, { onDelete: "set null" }),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    reopenedByUserId: text("reopened_by_user_id").references(() => user.id, { onDelete: "set null" }),
    reopenedAt: timestamp("reopened_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("accounting_periods_company_range_uidx").on(table.companyId, table.periodStart, table.periodEnd),
    index("accounting_periods_company_status_idx").on(table.companyId, table.status),
  ]
);

export const accountingIdempotencyKeys = pgTable(
  "accounting_idempotency_keys",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    idempotencyKey: text("idempotency_key").notNull(),
    operation: text("operation").notNull(), // POST_JOURNAL | REVERSE_JOURNAL | OPENING_BALANCE
    resourceId: uuid("resource_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("accounting_idempotency_company_key_uidx").on(table.companyId, table.idempotencyKey),
  ]
);

export const journalEntries = pgTable(
  "journal_entries",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    journalNumber: integer("journal_number").notNull(),
    transactionDate: date("transaction_date").notNull(),
    accountingPeriodId: uuid("accounting_period_id").references(() => accountingPeriods.id, {
      onDelete: "restrict",
    }),
    referenceNumber: text("reference_number"),
    description: text("description").notNull(),
    sourceType: text("source_type").notNull().default("MANUAL"), // MANUAL | OPENING_BALANCE | REVERSAL | ADJUSTMENT | SYSTEM
    sourceId: uuid("source_id"),
    status: text("status").notNull().default("DRAFT"), // DRAFT | POSTED | REVERSED
    currencyCode: char("currency_code", { length: 3 }).notNull().default("USD"),
    exchangeRate: numeric("exchange_rate", { precision: 20, scale: 8 }).notNull().default("1.00000000"),
    totalDebit: numeric("total_debit", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    totalCredit: numeric("total_credit", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    reversesJournalEntryId: uuid("reverses_journal_entry_id"),
    reversedByJournalEntryId: uuid("reversed_by_journal_entry_id"),
    reversalReason: text("reversal_reason"),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    postedByUserId: text("posted_by_user_id").references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    postedAt: timestamp("posted_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("journal_entries_company_number_uidx").on(table.companyId, table.journalNumber),
    index("journal_entries_company_date_idx").on(table.companyId, table.transactionDate),
    index("journal_entries_company_status_idx").on(table.companyId, table.status),
    index("journal_entries_source_idx").on(table.companyId, table.sourceType, table.sourceId),
    check("journal_entries_non_negative_totals_chk", sql`${table.totalDebit} >= 0 AND ${table.totalCredit} >= 0`),
    check(
      "journal_entries_posted_balanced_chk",
      sql`${table.status} = 'DRAFT' OR ${table.totalDebit} = ${table.totalCredit}`
    ),
  ]
);

export const journalLines = pgTable(
  "journal_lines",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    journalEntryId: uuid("journal_entry_id")
      .notNull()
      .references(() => journalEntries.id, { onDelete: "cascade" }),
    lineSequence: integer("line_sequence").notNull(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "restrict" }),
    description: text("description"),
    debitAmount: numeric("debit_amount", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    creditAmount: numeric("credit_amount", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    reference: text("reference"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("journal_lines_entry_seq_uidx").on(table.journalEntryId, table.lineSequence),
    index("journal_lines_company_account_idx").on(table.companyId, table.accountId),
    index("journal_lines_entry_idx").on(table.journalEntryId),
    check("journal_lines_non_negative_chk", sql`${table.debitAmount} >= 0 AND ${table.creditAmount} >= 0`),
    check(
      "journal_lines_single_side_chk",
      sql`NOT (${table.debitAmount} > 0 AND ${table.creditAmount} > 0)`
    ),
    check(
      "journal_lines_non_zero_chk",
      sql`(${table.debitAmount} > 0 OR ${table.creditAmount} > 0)`
    ),
  ]
);
