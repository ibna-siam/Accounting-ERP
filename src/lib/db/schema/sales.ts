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
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { accounts, journalEntries } from "./accounting";
import { user } from "./auth";
import { contacts } from "./contacts";
import { companies } from "./tenancy";

export const ESTIMATE_STATUSES = [
  "DRAFT",
  "SENT",
  "ACCEPTED",
  "DECLINED",
  "EXPIRED",
  "CONVERTED",
] as const;
export type EstimateStatus = (typeof ESTIMATE_STATUSES)[number];

export const INVOICE_STATUSES = [
  "DRAFT",
  "APPROVED",
  "ISSUED",
  "PARTIALLY_PAID",
  "PAID",
  "VOID",
] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export const CREDIT_NOTE_STATUSES = ["DRAFT", "ISSUED", "VOID"] as const;
export type CreditNoteStatus = (typeof CREDIT_NOTE_STATUSES)[number];

export const DISCOUNT_TYPES = ["NONE", "PERCENT", "FIXED"] as const;
export type DiscountType = (typeof DISCOUNT_TYPES)[number];

export const TAX_TREATMENTS = ["EXCLUSIVE", "INCLUSIVE", "EXEMPT"] as const;
export type TaxTreatment = (typeof TAX_TREATMENTS)[number];

export const salesSettings = pgTable(
  "sales_settings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    defaultSalesAccountId: uuid("default_sales_account_id").references(() => accounts.id, {
      onDelete: "set null",
    }),
    defaultArAccountId: uuid("default_ar_account_id").references(() => accounts.id, {
      onDelete: "set null",
    }),
    defaultTaxPayableAccountId: uuid("default_tax_payable_account_id").references(() => accounts.id, {
      onDelete: "set null",
    }),
    defaultPaymentTermsDays: integer("default_payment_terms_days").notNull().default(30),
    invoicePrefix: text("invoice_prefix").notNull().default("INV-"),
    nextInvoiceNumber: integer("next_invoice_number").notNull().default(1001),
    estimatePrefix: text("estimate_prefix").notNull().default("EST-"),
    nextEstimateNumber: integer("next_estimate_number").notNull().default(1001),
    creditNotePrefix: text("credit_note_prefix").notNull().default("CN-"),
    nextCreditNoteNumber: integer("next_credit_note_number").notNull().default(1001),
    defaultCurrency: char("default_currency", { length: 3 }).notNull().default("USD"),
    defaultFooter: text("default_footer"),
    defaultTemplate: text("default_template").notNull().default("EXECUTIVE"),
    updatedByUserId: text("updated_by_user_id").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("sales_settings_company_uidx").on(table.companyId)]
);

export const salesTaxRates = pgTable(
  "sales_tax_rates",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    ratePercent: numeric("rate_percent", { precision: 7, scale: 4 }).notNull(),
    taxAccountId: uuid("tax_account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "restrict" }),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("sales_tax_rates_company_code_uidx").on(table.companyId, table.code),
    check("sales_tax_rates_range_chk", sql`${table.ratePercent} >= 0 AND ${table.ratePercent} <= 100`),
  ]
);

export const estimates = pgTable(
  "estimates",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "restrict" }),
    estimateNumber: text("estimate_number").notNull(),
    referenceNumber: text("reference_number"),
    issueDate: date("issue_date").notNull(),
    expiryDate: date("expiry_date").notNull(),
    currencyCode: char("currency_code", { length: 3 }).notNull().default("USD"),
    taxTreatment: text("tax_treatment").notNull().default("EXCLUSIVE"),
    discountType: text("discount_type").notNull().default("NONE"),
    discountValue: numeric("discount_value", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    subtotal: numeric("subtotal", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    discountTotal: numeric("discount_total", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    taxTotal: numeric("tax_total", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    total: numeric("total", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    status: text("status").notNull().default("DRAFT"),
    notes: text("notes"),
    terms: text("terms"),
    customerSnapshot: jsonb("customer_snapshot").$type<Record<string, unknown>>().notNull().default({}),
    convertedInvoiceId: uuid("converted_invoice_id"),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("estimates_company_number_uidx").on(table.companyId, table.estimateNumber),
    index("estimates_company_status_idx").on(table.companyId, table.status),
    index("estimates_company_customer_idx").on(table.companyId, table.customerId),
  ]
);

export const estimateLines = pgTable(
  "estimate_lines",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    estimateId: uuid("estimate_id")
      .notNull()
      .references(() => estimates.id, { onDelete: "cascade" }),
    lineSequence: integer("line_sequence").notNull(),
    description: text("description").notNull(),
    quantity: numeric("quantity", { precision: 19, scale: 4 }).notNull(),
    unit: text("unit"),
    unitPrice: numeric("unit_price", { precision: 19, scale: 4 }).notNull(),
    discountType: text("discount_type").notNull().default("NONE"),
    discountValue: numeric("discount_value", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    taxRateId: uuid("tax_rate_id").references(() => salesTaxRates.id, { onDelete: "set null" }),
    taxRatePercent: numeric("tax_rate_percent", { precision: 7, scale: 4 }).notNull().default("0.0000"),
    incomeAccountId: uuid("income_account_id").references(() => accounts.id, { onDelete: "restrict" }),
    lineSubtotal: numeric("line_subtotal", { precision: 19, scale: 4 }).notNull(),
    lineTax: numeric("line_tax", { precision: 19, scale: 4 }).notNull(),
    lineTotal: numeric("line_total", { precision: 19, scale: 4 }).notNull(),
  },
  (table) => [uniqueIndex("estimate_lines_seq_uidx").on(table.estimateId, table.lineSequence)]
);

export const invoices = pgTable(
  "invoices",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "restrict" }),
    estimateId: uuid("estimate_id").references(() => estimates.id, { onDelete: "set null" }),
    invoiceNumber: text("invoice_number"), // Allocated atomically upon issuance (NULL while DRAFT)
    referenceNumber: text("reference_number"),
    issueDate: date("issue_date").notNull(),
    dueDate: date("due_date").notNull(),
    paymentTermsDays: integer("payment_terms_days").notNull().default(30),
    currencyCode: char("currency_code", { length: 3 }).notNull().default("USD"),
    exchangeRate: numeric("exchange_rate", { precision: 20, scale: 8 }).notNull().default("1.00000000"),
    taxTreatment: text("tax_treatment").notNull().default("EXCLUSIVE"),
    discountType: text("discount_type").notNull().default("NONE"),
    discountValue: numeric("discount_value", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    subtotal: numeric("subtotal", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    discountTotal: numeric("discount_total", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    taxTotal: numeric("tax_total", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    total: numeric("total", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    amountPaid: numeric("amount_paid", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    creditApplied: numeric("credit_applied", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    outstandingBalance: numeric("outstanding_balance", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    status: text("status").notNull().default("DRAFT"),
    customerSnapshot: jsonb("customer_snapshot").$type<Record<string, unknown>>().notNull().default({}),
    billingAddressSnapshot: jsonb("billing_address_snapshot").$type<Record<string, unknown>>(),
    shippingAddressSnapshot: jsonb("shipping_address_snapshot").$type<Record<string, unknown>>(),
    notes: text("notes"),
    terms: text("terms"),
    journalEntryId: uuid("journal_entry_id").references(() => journalEntries.id, { onDelete: "restrict" }),
    reversalJournalEntryId: uuid("reversal_journal_entry_id").references(() => journalEntries.id, {
      onDelete: "restrict",
    }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    deliveryStatus: text("delivery_status"), // MANUAL_SENT | EMAIL_SENT | EMAIL_UNCONFIGURED
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    approvedByUserId: text("approved_by_user_id").references(() => user.id, { onDelete: "set null" }),
    issuedAt: timestamp("issued_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("invoices_company_number_uidx").on(table.companyId, table.invoiceNumber),
    index("invoices_company_status_due_idx").on(table.companyId, table.status, table.dueDate),
    index("invoices_company_customer_idx").on(table.companyId, table.customerId),
    check("invoices_non_negative_total_chk", sql`${table.total} >= 0 AND ${table.amountPaid} >= 0`),
  ]
);

export const invoiceLines = pgTable(
  "invoice_lines",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    invoiceId: uuid("invoice_id")
      .notNull()
      .references(() => invoices.id, { onDelete: "cascade" }),
    lineSequence: integer("line_sequence").notNull(),
    description: text("description").notNull(),
    quantity: numeric("quantity", { precision: 19, scale: 4 }).notNull(),
    unit: text("unit"),
    unitPrice: numeric("unit_price", { precision: 19, scale: 4 }).notNull(),
    discountType: text("discount_type").notNull().default("NONE"),
    discountValue: numeric("discount_value", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    taxRateId: uuid("tax_rate_id").references(() => salesTaxRates.id, { onDelete: "set null" }),
    taxRatePercent: numeric("tax_rate_percent", { precision: 7, scale: 4 }).notNull().default("0.0000"),
    incomeAccountId: uuid("income_account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "restrict" }),
    lineSubtotal: numeric("line_subtotal", { precision: 19, scale: 4 }).notNull(),
    lineTax: numeric("line_tax", { precision: 19, scale: 4 }).notNull(),
    lineTotal: numeric("line_total", { precision: 19, scale: 4 }).notNull(),
  },
  (table) => [
    uniqueIndex("invoice_lines_seq_uidx").on(table.invoiceId, table.lineSequence),
    index("invoice_lines_invoice_idx").on(table.invoiceId),
  ]
);

export const creditNotes = pgTable(
  "credit_notes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "restrict" }),
    originalInvoiceId: uuid("original_invoice_id")
      .notNull()
      .references(() => invoices.id, { onDelete: "restrict" }),
    creditNoteNumber: text("credit_note_number"),
    issueDate: date("issue_date").notNull(),
    currencyCode: char("currency_code", { length: 3 }).notNull().default("USD"),
    taxTreatment: text("tax_treatment").notNull().default("EXCLUSIVE"),
    reason: text("reason").notNull(),
    subtotal: numeric("subtotal", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    taxTotal: numeric("tax_total", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    total: numeric("total", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    status: text("status").notNull().default("DRAFT"),
    journalEntryId: uuid("journal_entry_id").references(() => journalEntries.id, { onDelete: "restrict" }),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    issuedAt: timestamp("issued_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("credit_notes_company_number_uidx").on(table.companyId, table.creditNoteNumber),
    index("credit_notes_company_invoice_idx").on(table.companyId, table.originalInvoiceId),
  ]
);

export const creditNoteLines = pgTable(
  "credit_note_lines",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    creditNoteId: uuid("credit_note_id")
      .notNull()
      .references(() => creditNotes.id, { onDelete: "cascade" }),
    lineSequence: integer("line_sequence").notNull(),
    description: text("description").notNull(),
    quantity: numeric("quantity", { precision: 19, scale: 4 }).notNull(),
    unitPrice: numeric("unit_price", { precision: 19, scale: 4 }).notNull(),
    taxRateId: uuid("tax_rate_id").references(() => salesTaxRates.id, { onDelete: "set null" }),
    taxRatePercent: numeric("tax_rate_percent", { precision: 7, scale: 4 }).notNull().default("0.0000"),
    incomeAccountId: uuid("income_account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "restrict" }),
    lineSubtotal: numeric("line_subtotal", { precision: 19, scale: 4 }).notNull(),
    lineTax: numeric("line_tax", { precision: 19, scale: 4 }).notNull(),
    lineTotal: numeric("line_total", { precision: 19, scale: 4 }).notNull(),
  },
  (table) => [uniqueIndex("credit_note_lines_seq_uidx").on(table.creditNoteId, table.lineSequence)]
);

export const salesDocuments = pgTable(
  "sales_documents",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id").notNull(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    entityType: text("entity_type").notNull(), // INVOICE | ESTIMATE | CREDIT_NOTE
    entityId: uuid("entity_id").notNull(),
    bucketName: text("bucket_name").notNull(),
    objectKey: text("object_key").notNull(),
    fileName: text("file_name").notNull(),
    mimeType: text("mime_type").notNull().default("application/pdf"),
    sizeBytes: integer("size_bytes").notNull(),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("sales_documents_object_key_uidx").on(table.bucketName, table.objectKey),
    index("sales_documents_entity_idx").on(table.companyId, table.entityType, table.entityId),
  ]
);
