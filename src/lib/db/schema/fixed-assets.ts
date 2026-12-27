import {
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
import { supplierBillLines, supplierBills } from "./purchases";
import { companies } from "./tenancy";

export const DEPRECIATION_METHODS = [
  "STRAIGHT_LINE",
  "DECLINING_BALANCE",
  "DOUBLE_DECLINING_BALANCE",
] as const;
export type DepreciationMethod = (typeof DEPRECIATION_METHODS)[number];

export const FIXED_ASSET_STATUSES = [
  "DRAFT",
  "ACTIVE",
  "FULLY_DEPRECIATED",
  "DISPOSED",
  "WRITTEN_OFF",
  "ARCHIVED",
] as const;
export type FixedAssetStatus = (typeof FIXED_ASSET_STATUSES)[number];

export const DEPRECIATION_RUN_STATUSES = ["DRAFT", "VALIDATED", "POSTED", "REVERSED"] as const;
export type DepreciationRunStatus = (typeof DEPRECIATION_RUN_STATUSES)[number];

export const fixedAssetSettings = pgTable(
  "fixed_asset_settings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    assetPrefix: text("asset_prefix").notNull().default("FA-"),
    nextAssetNumber: integer("next_asset_number").notNull().default(1),
    prorationPolicy: text("proration_policy").notNull().default("FULL_MONTH"), // FULL_MONTH | EXACT_DAYS
    updatedByUserId: text("updated_by_user_id").references(() => user.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("fixed_asset_settings_company_idx").on(t.companyId)]
);

export const assetCategories = pgTable(
  "asset_categories",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    assetAccountId: uuid("asset_account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "restrict" }),
    accumulatedDepreciationAccountId: uuid("accumulated_depreciation_account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "restrict" }),
    depreciationExpenseAccountId: uuid("depreciation_expense_account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "restrict" }),
    disposalGainAccountId: uuid("disposal_gain_account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "restrict" }),
    disposalLossAccountId: uuid("disposal_loss_account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "restrict" }),
    defaultDepreciationMethod: text("default_depreciation_method").notNull().default("STRAIGHT_LINE"),
    defaultUsefulLifeMonths: integer("default_useful_life_months").notNull().default(60),
    defaultDecliningRatePercent: numeric("default_declining_rate_percent", { precision: 7, scale: 4 }),
    defaultResidualPercent: numeric("default_residual_percent", { precision: 7, scale: 4 }).notNull().default("0.0000"),
    capitalizationThreshold: numeric("capitalization_threshold", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    status: text("status").notNull().default("ACTIVE"), // ACTIVE | INACTIVE
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("asset_categories_company_code_idx").on(t.companyId, t.code),
    index("asset_categories_company_status_idx").on(t.companyId, t.status),
  ]
);

export const fixedAssets = pgTable(
  "fixed_assets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => assetCategories.id, { onDelete: "restrict" }),
    assetCode: text("asset_code").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    acquisitionDate: date("acquisition_date").notNull(),
    capitalizationDate: date("capitalization_date"),
    inServiceDate: date("in_service_date"),
    depreciationStartDate: date("depreciation_start_date").notNull(),
    currencyCode: text("currency_code").notNull().default("USD"),
    acquisitionCost: numeric("acquisition_cost", { precision: 19, scale: 4 }).notNull(),
    capitalizedCost: numeric("capitalized_cost", { precision: 19, scale: 4 }).notNull(),
    residualValue: numeric("residual_value", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    accumulatedDepreciation: numeric("accumulated_depreciation", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    netBookValue: numeric("net_book_value", { precision: 19, scale: 4 }).notNull(),
    usefulLifeMonths: integer("useful_life_months").notNull(),
    depreciationMethod: text("depreciation_method").notNull().default("STRAIGHT_LINE"),
    decliningRatePercent: numeric("declining_rate_percent", { precision: 7, scale: 4 }),
    prorationPolicy: text("proration_policy").notNull().default("FULL_MONTH"),
    location: text("location"),
    department: text("department"),
    serialNumber: text("serial_number"),
    manufacturer: text("manufacturer"),
    model: text("model"),
    supplierId: uuid("supplier_id").references(() => contacts.id, { onDelete: "set null" }),
    sourceBillId: uuid("source_bill_id").references(() => supplierBills.id, { onDelete: "set null" }),
    sourceBillLineId: uuid("source_bill_line_id").references(() => supplierBillLines.id, { onDelete: "set null" }),
    acquisitionJournalEntryId: uuid("acquisition_journal_entry_id").references(() => journalEntries.id, {
      onDelete: "restrict",
    }),
    disposalDate: date("disposal_date"),
    disposalType: text("disposal_type"), // SALE | WRITE_OFF | SCRAP
    disposalReason: text("disposal_reason"),
    disposalProceeds: numeric("disposal_proceeds", { precision: 19, scale: 4 }),
    disposalGainLoss: numeric("disposal_gain_loss", { precision: 19, scale: 4 }),
    disposalJournalEntryId: uuid("disposal_journal_entry_id").references(() => journalEntries.id, {
      onDelete: "restrict",
    }),
    status: text("status").notNull().default("DRAFT"),
    notes: text("notes"),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("fixed_assets_company_code_idx").on(t.companyId, t.assetCode),
    uniqueIndex("fixed_assets_company_bill_line_idx").on(t.companyId, t.sourceBillLineId),
    index("fixed_assets_company_status_idx").on(t.companyId, t.status),
    index("fixed_assets_company_category_idx").on(t.companyId, t.categoryId),
  ]
);

export const depreciationRuns = pgTable(
  "depreciation_runs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    periodKey: text("period_key").notNull(), // YYYY-MM
    periodStartDate: date("period_start_date").notNull(),
    periodEndDate: date("period_end_date").notNull(),
    runDate: date("run_date").notNull(),
    assetCount: integer("asset_count").notNull().default(0),
    totalDepreciation: numeric("total_depreciation", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    status: text("status").notNull().default("POSTED"),
    journalEntryId: uuid("journal_entry_id").references(() => journalEntries.id, { onDelete: "restrict" }),
    reversalJournalEntryId: uuid("reversal_journal_entry_id").references(() => journalEntries.id, {
      onDelete: "restrict",
    }),
    idempotencyKey: text("idempotency_key"),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    postedByUserId: text("posted_by_user_id").references(() => user.id, { onDelete: "set null" }),
    postedAt: timestamp("posted_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("depreciation_runs_company_idempotency_idx").on(t.companyId, t.idempotencyKey),
    index("depreciation_runs_company_period_idx").on(t.companyId, t.periodKey),
  ]
);

export const depreciationRunItems = pgTable(
  "depreciation_run_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    runId: uuid("run_id")
      .notNull()
      .references(() => depreciationRuns.id, { onDelete: "cascade" }),
    assetId: uuid("asset_id")
      .notNull()
      .references(() => fixedAssets.id, { onDelete: "restrict" }),
    periodKey: text("period_key").notNull(),
    openingCarryingAmount: numeric("opening_carrying_amount", { precision: 19, scale: 4 }).notNull(),
    depreciationAmount: numeric("depreciation_amount", { precision: 19, scale: 4 }).notNull(),
    closingAccumulatedDepreciation: numeric("closing_accumulated_depreciation", { precision: 19, scale: 4 }).notNull(),
    closingCarryingAmount: numeric("closing_carrying_amount", { precision: 19, scale: 4 }).notNull(),
    status: text("status").notNull().default("POSTED"), // POSTED | REVERSED
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("depreciation_run_items_run_idx").on(t.runId),
    index("depreciation_run_items_asset_period_idx").on(t.companyId, t.assetId, t.periodKey),
  ]
);

export const assetTransfers = pgTable(
  "asset_transfers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    assetId: uuid("asset_id")
      .notNull()
      .references(() => fixedAssets.id, { onDelete: "cascade" }),
    fromLocation: text("from_location"),
    toLocation: text("to_location"),
    fromDepartment: text("from_department"),
    toDepartment: text("to_department"),
    effectiveDate: date("effective_date").notNull(),
    reason: text("reason").notNull(),
    transferredByUserId: text("transferred_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("asset_transfers_asset_idx").on(t.assetId)]
);

export const assetAdjustments = pgTable(
  "asset_adjustments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    assetId: uuid("asset_id")
      .notNull()
      .references(() => fixedAssets.id, { onDelete: "cascade" }),
    effectiveDate: date("effective_date").notNull(),
    reason: text("reason").notNull(),
    previousConfig: jsonb("previous_config").$type<Record<string, unknown>>().notNull(),
    newConfig: jsonb("new_config").$type<Record<string, unknown>>().notNull(),
    adjustedByUserId: text("adjusted_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("asset_adjustments_asset_idx").on(t.assetId)]
);
