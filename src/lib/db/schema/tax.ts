import {
  boolean,
  date,
  index,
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
import { purchaseTaxRates } from "./purchases";
import { salesTaxRates } from "./sales";
import { companies } from "./tenancy";

export const TAX_REGISTRATION_TYPES = [
  "VAT",
  "GST",
  "SALES_TAX",
  "CONSUMPTION_TAX",
  "WITHHOLDING",
  "OTHER",
] as const;
export type TaxRegistrationType = (typeof TAX_REGISTRATION_TYPES)[number];

export const TAX_REPORTING_FREQUENCIES = ["MONTHLY", "QUARTERLY", "ANNUAL", "CUSTOM"] as const;
export type TaxReportingFrequency = (typeof TAX_REPORTING_FREQUENCIES)[number];

export const TAX_CODE_CATEGORIES = [
  "STANDARD",
  "ZERO_RATED",
  "EXEMPT",
  "OUT_OF_SCOPE",
] as const;
export type TaxCodeCategory = (typeof TAX_CODE_CATEGORIES)[number];

export const TAX_APPLICABILITIES = ["SALES", "PURCHASE", "BOTH"] as const;
export type TaxApplicability = (typeof TAX_APPLICABILITIES)[number];

export const WITHHOLDING_CATEGORIES = [
  "SUPPLIER_PAYMENT",
  "CUSTOMER_RECEIPT",
  "PROFESSIONAL_SERVICE",
  "CONTRACTUAL",
  "OTHER",
] as const;
export type WithholdingCategory = (typeof WITHHOLDING_CATEGORIES)[number];

export const TAX_ADJUSTMENT_STATUSES = [
  "DRAFT",
  "SUBMITTED",
  "APPROVED",
  "POSTED",
  "REJECTED",
] as const;
export type TaxAdjustmentStatus = (typeof TAX_ADJUSTMENT_STATUSES)[number];

export const TAX_PERIOD_STATUSES = ["OPEN", "IN_PREPARATION", "FINALIZED", "REOPENED"] as const;
export type TaxPeriodStatus = (typeof TAX_PERIOD_STATUSES)[number];

export const TAX_RETURN_STATUSES = ["DRAFT", "UNDER_REVIEW", "APPROVED", "FINALIZED"] as const;
export type TaxReturnStatus = (typeof TAX_RETURN_STATUSES)[number];

export const taxJurisdictions = pgTable(
  "tax_jurisdictions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    countryCode: text("country_code").notNull(),
    regionName: text("region_name"),
    authorityName: text("authority_name").notNull(),
    registrationType: text("registration_type").notNull().default("VAT"),
    taxIdNumber: text("tax_id_number"),
    registrationNumber: text("registration_number"),
    effectiveFrom: date("effective_from").notNull(),
    effectiveTo: date("effective_to"),
    reportingFrequency: text("reporting_frequency").notNull().default("MONTHLY"),
    currencyCode: text("currency_code").notNull().default("USD"),
    status: text("status").notNull().default("ACTIVE"),
    outputTaxAccountId: uuid("output_tax_account_id").references(() => accounts.id, {
      onDelete: "set null",
    }),
    inputTaxAccountId: uuid("input_tax_account_id").references(() => accounts.id, {
      onDelete: "set null",
    }),
    withholdingPayableAccountId: uuid("withholding_payable_account_id").references(
      () => accounts.id,
      { onDelete: "set null" }
    ),
    withholdingReceivableAccountId: uuid("withholding_receivable_account_id").references(
      () => accounts.id,
      { onDelete: "set null" }
    ),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("tax_jurisdictions_company_code_idx").on(t.companyId, t.code),
    index("tax_jurisdictions_company_status_idx").on(t.companyId, t.status),
  ]
);

export const taxCodes = pgTable(
  "tax_codes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    jurisdictionId: uuid("jurisdiction_id").references(() => taxJurisdictions.id, {
      onDelete: "set null",
    }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    category: text("category").notNull().default("STANDARD"),
    applicability: text("applicability").notNull().default("BOTH"),
    defaultTreatment: text("default_treatment").notNull().default("EXCLUSIVE"),
    ratePercent: numeric("rate_percent", { precision: 7, scale: 4 }).notNull().default("0.0000"),
    recoverablePercent: numeric("recoverable_percent", { precision: 7, scale: 4 })
      .notNull()
      .default("100.0000"),
    exemptionReason: text("exemption_reason"),
    effectiveFrom: date("effective_from").notNull(),
    effectiveTo: date("effective_to"),
    outputTaxAccountId: uuid("output_tax_account_id").references(() => accounts.id, {
      onDelete: "restrict",
    }),
    inputTaxAccountId: uuid("input_tax_account_id").references(() => accounts.id, {
      onDelete: "restrict",
    }),
    nonRecoverableExpenseAccountId: uuid("non_recoverable_expense_account_id").references(
      () => accounts.id,
      { onDelete: "restrict" }
    ),
    linkedSalesTaxRateId: uuid("linked_sales_tax_rate_id").references(() => salesTaxRates.id, {
      onDelete: "set null",
    }),
    linkedPurchaseTaxRateId: uuid("linked_purchase_tax_rate_id").references(
      () => purchaseTaxRates.id,
      { onDelete: "set null" }
    ),
    status: text("status").notNull().default("ACTIVE"),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("tax_codes_company_code_eff_idx").on(t.companyId, t.code, t.effectiveFrom),
    index("tax_codes_company_status_idx").on(t.companyId, t.status),
  ]
);

export const taxTransactions = pgTable(
  "tax_transactions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    jurisdictionId: uuid("jurisdiction_id").references(() => taxJurisdictions.id, {
      onDelete: "set null",
    }),
    taxCodeId: uuid("tax_code_id").references(() => taxCodes.id, { onDelete: "set null" }),
    taxCode: text("tax_code").notNull(),
    direction: text("direction").notNull(), // OUTPUT | INPUT
    taxCategory: text("tax_category").notNull().default("STANDARD"),
    sourceType: text("source_type").notNull(), // INVOICE | CREDIT_NOTE | SUPPLIER_BILL | SUPPLIER_CREDIT_NOTE | TAX_ADJUSTMENT
    sourceId: text("source_id").notNull(),
    sourceNumber: text("source_number").notNull(),
    transactionDate: date("transaction_date").notNull(),
    reportingDate: date("reporting_date").notNull(),
    taxTreatment: text("tax_treatment").notNull().default("EXCLUSIVE"),
    taxableAmount: numeric("taxable_amount", { precision: 19, scale: 4 }).notNull(),
    taxAmount: numeric("tax_amount", { precision: 19, scale: 4 }).notNull(),
    recoverableTaxAmount: numeric("recoverable_tax_amount", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    nonRecoverableTaxAmount: numeric("non_recoverable_tax_amount", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    journalEntryId: uuid("journal_entry_id").references(() => journalEntries.id, {
      onDelete: "set null",
    }),
    isReversed: boolean("is_reversed").notNull().default(false),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("tax_transactions_company_src_code_idx").on(
      t.companyId,
      t.sourceType,
      t.sourceId,
      t.taxCode
    ),
    index("tax_transactions_company_rep_date_idx").on(t.companyId, t.reportingDate),
    index("tax_transactions_company_dir_idx").on(t.companyId, t.direction),
  ]
);

export const withholdingTaxCodes = pgTable(
  "withholding_tax_codes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    jurisdictionId: uuid("jurisdiction_id").references(() => taxJurisdictions.id, {
      onDelete: "set null",
    }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    category: text("category").notNull().default("SUPPLIER_PAYMENT"),
    ratePercent: numeric("rate_percent", { precision: 7, scale: 4 }).notNull(),
    effectiveFrom: date("effective_from").notNull(),
    effectiveTo: date("effective_to"),
    payableAccountId: uuid("payable_account_id").references(() => accounts.id, {
      onDelete: "restrict",
    }),
    receivableAccountId: uuid("receivable_account_id").references(() => accounts.id, {
      onDelete: "restrict",
    }),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("withholding_tax_codes_company_code_idx").on(t.companyId, t.code)]
);

export const withholdingTaxTransactions = pgTable(
  "withholding_tax_transactions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    whtCodeId: uuid("wht_code_id")
      .notNull()
      .references(() => withholdingTaxCodes.id, { onDelete: "restrict" }),
    direction: text("direction").notNull(), // PAYABLE (deducted from supplier) | RECEIVABLE (deducted by customer)
    contactId: uuid("contact_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "restrict" }),
    sourceType: text("source_type").notNull(),
    sourceId: text("source_id"),
    certificateNumber: text("certificate_number"),
    transactionDate: date("transaction_date").notNull(),
    grossAmount: numeric("gross_amount", { precision: 19, scale: 4 }).notNull(),
    withheldAmount: numeric("withheld_amount", { precision: 19, scale: 4 }).notNull(),
    settledAmount: numeric("settled_amount", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    status: text("status").notNull().default("DEDUCTED"), // DEDUCTED | SETTLED | REVERSED
    journalEntryId: uuid("journal_entry_id").references(() => journalEntries.id, {
      onDelete: "restrict",
    }),
    settlementJournalEntryId: uuid("settlement_journal_entry_id").references(
      () => journalEntries.id,
      { onDelete: "restrict" }
    ),
    idempotencyKey: text("idempotency_key").notNull(),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("wht_tx_company_idem_idx").on(t.companyId, t.idempotencyKey),
    index("wht_tx_company_status_idx").on(t.companyId, t.status),
  ]
);

export const taxPeriods = pgTable(
  "tax_periods",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    jurisdictionId: uuid("jurisdiction_id")
      .notNull()
      .references(() => taxJurisdictions.id, { onDelete: "restrict" }),
    periodKey: text("period_key").notNull(),
    frequency: text("frequency").notNull().default("MONTHLY"),
    startDate: date("start_date").notNull(),
    endDate: date("end_date").notNull(),
    filingDueDate: date("filing_due_date").notNull(),
    status: text("status").notNull().default("OPEN"),
    finalizedAt: timestamp("finalized_at"),
    finalizedByUserId: text("finalized_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    reopenedReason: text("reopened_reason"),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("tax_periods_company_jur_key_idx").on(
      t.companyId,
      t.jurisdictionId,
      t.periodKey
    ),
  ]
);

export const taxAdjustments = pgTable(
  "tax_adjustments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    adjustmentNumber: text("adjustment_number").notNull(),
    jurisdictionId: uuid("jurisdiction_id").references(() => taxJurisdictions.id, {
      onDelete: "set null",
    }),
    taxPeriodId: uuid("tax_period_id").references(() => taxPeriods.id, { onDelete: "set null" }),
    taxCodeId: uuid("tax_code_id").references(() => taxCodes.id, { onDelete: "set null" }),
    adjustmentType: text("adjustment_type").notNull(), // OUTPUT_TAX | INPUT_TAX | PRIOR_PERIOD | ROUNDING | CORRECTION
    direction: text("direction").notNull(), // INCREASE_LIABILITY | DECREASE_LIABILITY
    adjustmentDate: date("adjustment_date").notNull(),
    taxableAmount: numeric("taxable_amount", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    taxAmount: numeric("tax_amount", { precision: 19, scale: 4 }).notNull(),
    taxAccountId: uuid("tax_account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "restrict" }),
    offsetAccountId: uuid("offset_account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "restrict" }),
    reason: text("reason").notNull(),
    status: text("status").notNull().default("DRAFT"),
    journalEntryId: uuid("journal_entry_id").references(() => journalEntries.id, {
      onDelete: "restrict",
    }),
    idempotencyKey: text("idempotency_key").notNull(),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    approvedByUserId: text("approved_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    approvedAt: timestamp("approved_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("tax_adjustments_company_num_idx").on(t.companyId, t.adjustmentNumber),
    uniqueIndex("tax_adjustments_company_idem_idx").on(t.companyId, t.idempotencyKey),
  ]
);

export const taxReturns = pgTable(
  "tax_returns",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    returnNumber: text("return_number").notNull(),
    jurisdictionId: uuid("jurisdiction_id")
      .notNull()
      .references(() => taxJurisdictions.id, { onDelete: "restrict" }),
    taxPeriodId: uuid("tax_period_id")
      .notNull()
      .references(() => taxPeriods.id, { onDelete: "restrict" }),
    status: text("status").notNull().default("DRAFT"),
    standardRatedSales: numeric("standard_rated_sales", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    zeroRatedSales: numeric("zero_rated_sales", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    exemptSales: numeric("exempt_sales", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    outOfScopeSales: numeric("out_of_scope_sales", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    outputTaxAmount: numeric("output_tax_amount", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    standardRatedPurchases: numeric("standard_rated_purchases", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    recoverableInputTax: numeric("recoverable_input_tax", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    nonRecoverableInputTax: numeric("non_recoverable_input_tax", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    adjustmentsAmount: numeric("adjustments_amount", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    netTaxPayable: numeric("net_tax_payable", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    netTaxRecoverable: numeric("net_tax_recoverable", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    boxBreakdown: jsonb("box_breakdown").$type<Record<string, unknown>>().notNull().default({}),
    reviewerNotes: text("reviewer_notes"),
    preparedByUserId: text("prepared_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    approvedByUserId: text("approved_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    finalizedByUserId: text("finalized_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    finalizedAt: timestamp("finalized_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("tax_returns_company_num_idx").on(t.companyId, t.returnNumber),
    index("tax_returns_company_period_idx").on(t.companyId, t.taxPeriodId),
  ]
);
