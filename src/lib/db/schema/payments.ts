import {
  date,
  index,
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
import { supplierBills } from "./purchases";
import { invoices } from "./sales";
import { companies } from "./tenancy";

export const PAYMENT_DIRECTIONS = ["CUSTOMER_RECEIPT", "SUPPLIER_PAYMENT"] as const;
export type PaymentDirection = (typeof PAYMENT_DIRECTIONS)[number];

export const PAYMENT_METHODS = ["BANK_TRANSFER", "CASH", "CHECK", "CARD", "OTHER"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_STATUSES = ["POSTED", "REVERSED"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const ALLOCATION_TARGET_TYPES = ["INVOICE", "SUPPLIER_BILL"] as const;
export type AllocationTargetType = (typeof ALLOCATION_TARGET_TYPES)[number];

export const ALLOCATION_STATUSES = ["ACTIVE", "REVERSED"] as const;
export type AllocationStatus = (typeof ALLOCATION_STATUSES)[number];

export const payments = pgTable(
  "payments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    direction: text("direction").notNull(), // CUSTOMER_RECEIPT | SUPPLIER_PAYMENT
    contactId: uuid("contact_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "restrict" }),
    paymentNumber: text("payment_number").notNull(),
    paymentDate: date("payment_date").notNull(),
    paymentMethod: text("payment_method").notNull().default("BANK_TRANSFER"),
    cashBankAccountId: uuid("cash_bank_account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "restrict" }),
    currencyCode: text("currency_code").notNull().default("USD"),
    exchangeRate: numeric("exchange_rate", { precision: 20, scale: 8 }).notNull().default("1.00000000"),
    amount: numeric("amount", { precision: 19, scale: 4 }).notNull(),
    allocatedAmount: numeric("allocated_amount", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    unallocatedAmount: numeric("unallocated_amount", { precision: 19, scale: 4 }).notNull(),
    referenceNumber: text("reference_number"),
    externalReference: text("external_reference"),
    notes: text("notes"),
    status: text("status").notNull().default("POSTED"),
    journalEntryId: uuid("journal_entry_id").references(() => journalEntries.id, { onDelete: "restrict" }),
    reversalJournalEntryId: uuid("reversal_journal_entry_id").references(() => journalEntries.id, {
      onDelete: "restrict",
    }),
    idempotencyKey: text("idempotency_key"),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("payments_company_number_idx").on(t.companyId, t.paymentNumber),
    uniqueIndex("payments_company_idempotency_idx").on(t.companyId, t.idempotencyKey),
    index("payments_company_direction_idx").on(t.companyId, t.direction),
    index("payments_company_contact_idx").on(t.companyId, t.contactId),
    index("payments_company_date_idx").on(t.companyId, t.paymentDate),
  ]
);

export const paymentAllocations = pgTable(
  "payment_allocations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    paymentId: uuid("payment_id")
      .notNull()
      .references(() => payments.id, { onDelete: "restrict" }),
    targetType: text("target_type").notNull(), // INVOICE | SUPPLIER_BILL
    invoiceId: uuid("invoice_id").references(() => invoices.id, { onDelete: "restrict" }),
    supplierBillId: uuid("supplier_bill_id").references(() => supplierBills.id, { onDelete: "restrict" }),
    allocatedAmount: numeric("allocated_amount", { precision: 19, scale: 4 }).notNull(),
    allocationDate: date("allocation_date").notNull(),
    status: text("status").notNull().default("ACTIVE"),
    reversedAt: timestamp("reversed_at"),
    reversedByUserId: text("reversed_by_user_id").references(() => user.id, { onDelete: "set null" }),
    reversalReason: text("reversal_reason"),
    idempotencyKey: text("idempotency_key"),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("payment_allocations_company_idempotency_idx").on(t.companyId, t.idempotencyKey),
    index("payment_allocations_payment_idx").on(t.paymentId),
    index("payment_allocations_invoice_idx").on(t.invoiceId),
    index("payment_allocations_bill_idx").on(t.supplierBillId),
  ]
);
