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
import { companies, organizations } from "./tenancy";

export const SUPPLIER_BILL_STATUSES = [
  "DRAFT",
  "APPROVED",
  "ISSUED",
  "PARTIALLY_PAID",
  "PAID",
  "VOID",
] as const;
export type SupplierBillStatus = (typeof SUPPLIER_BILL_STATUSES)[number];

export const SUPPLIER_CREDIT_NOTE_STATUSES = ["DRAFT", "APPROVED", "ISSUED", "VOID"] as const;
export type SupplierCreditNoteStatus = (typeof SUPPLIER_CREDIT_NOTE_STATUSES)[number];

export const purchaseSettings = pgTable(
  "purchase_settings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    defaultApAccountId: uuid("default_ap_account_id").references(() => accounts.id, {
      onDelete: "set null",
    }),
    defaultExpenseAccountId: uuid("default_expense_account_id").references(() => accounts.id, {
      onDelete: "set null",
    }),
    defaultInputTaxAccountId: uuid("default_input_tax_account_id").references(() => accounts.id, {
      onDelete: "set null",
    }),
    defaultPaymentTermsDays: integer("default_payment_terms_days").notNull().default(30),
    billPrefix: text("bill_prefix").notNull().default("BILL-"),
    nextBillNumber: integer("next_bill_number").notNull().default(1),
    supplierCreditNotePrefix: text("supplier_credit_note_prefix").notNull().default("SCN-"),
    nextSupplierCreditNoteNumber: integer("next_supplier_credit_note_number").notNull().default(1),
    paymentPrefix: text("payment_prefix").notNull().default("PAY-"),
    nextPaymentNumber: integer("next_payment_number").notNull().default(1),
    receiptPrefix: text("receipt_prefix").notNull().default("RCPT-"),
    nextReceiptNumber: integer("next_receipt_number").notNull().default(1),
    defaultCurrency: text("default_currency").notNull().default("USD"),
    defaultTaxTreatment: text("default_tax_treatment").notNull().default("EXCLUSIVE"),
    defaultFooter: text("default_footer"),
    updatedByUserId: text("updated_by_user_id").references(() => user.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("purchase_settings_company_idx").on(t.companyId)]
);

export const purchaseTaxRates = pgTable(
  "purchase_tax_rates",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    ratePercent: numeric("rate_percent", { precision: 7, scale: 4 }).notNull(),
    taxAccountId: uuid("tax_account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "restrict" }),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("purchase_tax_rates_company_code_idx").on(t.companyId, t.code)]
);

export const supplierBills = pgTable(
  "supplier_bills",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    supplierId: uuid("supplier_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "restrict" }),
    billNumber: text("bill_number"),
    supplierInvoiceNumber: text("supplier_invoice_number"),
    internalReference: text("internal_reference"),
    issueDate: date("issue_date").notNull(),
    dueDate: date("due_date").notNull(),
    paymentTermsDays: integer("payment_terms_days").notNull().default(30),
    currencyCode: text("currency_code").notNull().default("USD"),
    exchangeRate: numeric("exchange_rate", { precision: 20, scale: 8 }).notNull().default("1.00000000"),
    taxTreatment: text("tax_treatment").notNull().default("EXCLUSIVE"),
    discountType: text("discount_type").notNull().default("NONE"),
    discountValue: numeric("discount_value", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    subtotal: numeric("subtotal", { precision: 19, scale: 4 }).notNull(),
    discountTotal: numeric("discount_total", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    taxTotal: numeric("tax_total", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    total: numeric("total", { precision: 19, scale: 4 }).notNull(),
    amountPaid: numeric("amount_paid", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    creditApplied: numeric("credit_applied", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    outstandingBalance: numeric("outstanding_balance", { precision: 19, scale: 4 }).notNull(),
    status: text("status").notNull().default("DRAFT"),
    journalEntryId: uuid("journal_entry_id").references(() => journalEntries.id, { onDelete: "restrict" }),
    reversalJournalEntryId: uuid("reversal_journal_entry_id").references(() => journalEntries.id, {
      onDelete: "restrict",
    }),
    supplierSnapshot: jsonb("supplier_snapshot").$type<Record<string, unknown>>(),
    billingAddressSnapshot: jsonb("billing_address_snapshot").$type<Record<string, unknown>>(),
    notes: text("notes"),
    terms: text("terms"),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    approvedByUserId: text("approved_by_user_id").references(() => user.id, { onDelete: "set null" }),
    issuedAt: timestamp("issued_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("supplier_bills_company_number_idx").on(t.companyId, t.billNumber),
    index("supplier_bills_company_status_idx").on(t.companyId, t.status),
    index("supplier_bills_company_supplier_idx").on(t.companyId, t.supplierId),
    index("supplier_bills_company_due_date_idx").on(t.companyId, t.dueDate),
    index("supplier_bills_company_supplier_ref_idx").on(t.companyId, t.supplierId, t.supplierInvoiceNumber),
  ]
);

export const supplierBillLines = pgTable(
  "supplier_bill_lines",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    billId: uuid("bill_id")
      .notNull()
      .references(() => supplierBills.id, { onDelete: "cascade" }),
    lineSequence: integer("line_sequence").notNull(),
    description: text("description").notNull(),
    quantity: numeric("quantity", { precision: 19, scale: 4 }).notNull(),
    unit: text("unit"),
    unitPrice: numeric("unit_price", { precision: 19, scale: 4 }).notNull(),
    discountType: text("discount_type").notNull().default("NONE"),
    discountValue: numeric("discount_value", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    taxRateId: uuid("tax_rate_id").references(() => purchaseTaxRates.id, { onDelete: "set null" }),
    taxRatePercent: numeric("tax_rate_percent", { precision: 7, scale: 4 }).notNull().default("0.0000"),
    expenseAccountId: uuid("expense_account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "restrict" }),
    lineSubtotal: numeric("line_subtotal", { precision: 19, scale: 4 }).notNull(),
    lineTax: numeric("line_tax", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    lineTotal: numeric("line_total", { precision: 19, scale: 4 }).notNull(),
  },
  (t) => [index("supplier_bill_lines_bill_idx").on(t.billId)]
);

export const supplierCreditNotes = pgTable(
  "supplier_credit_notes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    supplierId: uuid("supplier_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "restrict" }),
    originalBillId: uuid("original_bill_id").references(() => supplierBills.id, {
      onDelete: "restrict",
    }),
    creditNoteNumber: text("credit_note_number"),
    supplierReference: text("supplier_reference"),
    issueDate: date("issue_date").notNull(),
    currencyCode: text("currency_code").notNull().default("USD"),
    taxTreatment: text("tax_treatment").notNull().default("EXCLUSIVE"),
    reason: text("reason").notNull(),
    subtotal: numeric("subtotal", { precision: 19, scale: 4 }).notNull(),
    taxTotal: numeric("tax_total", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    total: numeric("total", { precision: 19, scale: 4 }).notNull(),
    status: text("status").notNull().default("DRAFT"),
    journalEntryId: uuid("journal_entry_id").references(() => journalEntries.id, { onDelete: "restrict" }),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    issuedAt: timestamp("issued_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("supplier_credit_notes_company_number_idx").on(t.companyId, t.creditNoteNumber),
    index("supplier_credit_notes_company_bill_idx").on(t.companyId, t.originalBillId),
  ]
);

export const supplierCreditNoteLines = pgTable(
  "supplier_credit_note_lines",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    creditNoteId: uuid("credit_note_id")
      .notNull()
      .references(() => supplierCreditNotes.id, { onDelete: "cascade" }),
    lineSequence: integer("line_sequence").notNull(),
    description: text("description").notNull(),
    quantity: numeric("quantity", { precision: 19, scale: 4 }).notNull(),
    unitPrice: numeric("unit_price", { precision: 19, scale: 4 }).notNull(),
    taxRateId: uuid("tax_rate_id").references(() => purchaseTaxRates.id, { onDelete: "set null" }),
    taxRatePercent: numeric("tax_rate_percent", { precision: 7, scale: 4 }).notNull().default("0.0000"),
    expenseAccountId: uuid("expense_account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "restrict" }),
    lineSubtotal: numeric("line_subtotal", { precision: 19, scale: 4 }).notNull(),
    lineTax: numeric("line_tax", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    lineTotal: numeric("line_total", { precision: 19, scale: 4 }).notNull(),
  },
  (t) => [index("supplier_credit_note_lines_cn_idx").on(t.creditNoteId)]
);

export const purchaseDocuments = pgTable(
  "purchase_documents",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    entityType: text("entity_type").notNull(), // SUPPLIER_BILL | SUPPLIER_CREDIT_NOTE
    entityId: uuid("entity_id").notNull(),
    bucketName: text("bucket_name").notNull(),
    objectKey: text("object_key").notNull(),
    fileName: text("file_name").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("purchase_documents_object_key_idx").on(t.objectKey),
    index("purchase_documents_company_entity_idx").on(t.companyId, t.entityType, t.entityId),
  ]
);
