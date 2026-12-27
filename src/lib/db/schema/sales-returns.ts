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
import { accounts, journalEntries } from "./accounting";
import { user } from "./auth";
import { contacts } from "./contacts";
import { inventoryItems, inventoryMovements, inventoryWarehouses } from "./inventory";
import { payments } from "./payments";
import { creditNotes, invoiceLines, invoices } from "./sales";
import { salesOrderLines, salesOrders, shipmentLines, shipments } from "./sales-orders";
import { companies } from "./tenancy";

export const CUSTOMER_RETURN_STATUSES = [
  "DRAFT",
  "SUBMITTED",
  "UNDER_REVIEW",
  "APPROVED",
  "REJECTED",
  "AWAITING_RECEIPT",
  "PARTIALLY_RECEIVED",
  "RECEIVED",
  "INSPECTED",
  "PARTIALLY_PROCESSED",
  "PROCESSED",
  "CLOSED",
  "ON_HOLD",
  "CANCELLED",
] as const;
export type CustomerReturnStatus = (typeof CUSTOMER_RETURN_STATUSES)[number];

export const RETURN_SETTLEMENT_PREFERENCES = [
  "CREDIT_NOTE",
  "REFUND",
  "ACCOUNT_CREDIT",
] as const;
export type ReturnSettlementPreference = (typeof RETURN_SETTLEMENT_PREFERENCES)[number];

export const RETURN_DISPOSITIONS = [
  "RESTOCK",
  "REPAIR",
  "QUARANTINE",
  "DAMAGED",
  "WRITE_OFF",
  "REJECT_RETURN",
] as const;
export type ReturnDisposition = (typeof RETURN_DISPOSITIONS)[number];

export const CUSTOMER_REFUND_STATUSES = [
  "PENDING_APPROVAL",
  "APPROVED",
  "PROCESSED",
  "REVERSED",
  "REJECTED",
] as const;
export type CustomerRefundStatus = (typeof CUSTOMER_REFUND_STATUSES)[number];

export const CUSTOMER_REFUND_METHODS = [
  "BANK_TRANSFER",
  "CASH",
  "CARD_REVERSAL",
  "ACCOUNT_CREDIT",
] as const;
export type CustomerRefundMethod = (typeof CUSTOMER_REFUND_METHODS)[number];

export const salesReturnSettings = pgTable(
  "sales_return_settings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    rmaPrefix: text("rma_prefix").notNull().default("RMA-"),
    nextRmaNumber: integer("next_rma_number").notNull().default(1),
    returnReceiptPrefix: text("return_receipt_prefix").notNull().default("RRN-"),
    nextReturnReceiptNumber: integer("next_return_receipt_number").notNull().default(1),
    refundPrefix: text("refund_prefix").notNull().default("RFD-"),
    nextRefundNumber: integer("next_refund_number").notNull().default(1),
    returnWindowDays: integer("return_window_days").notNull().default(30),
    defaultRestockingFeePercent: numeric("default_restocking_fee_percent", {
      precision: 7,
      scale: 4,
    })
      .notNull()
      .default("0.0000"),
    restockingFeeAccountId: uuid("restocking_fee_account_id").references(() => accounts.id, {
      onDelete: "set null",
    }),
    requireReturnApproval: boolean("require_return_approval").notNull().default(true),
    allowSelfApproval: boolean("allow_self_approval").notNull().default(false),
    approvalThresholdAmount: numeric("approval_threshold_amount", { precision: 19, scale: 4 })
      .notNull()
      .default("5000.0000"),
    updatedByUserId: text("updated_by_user_id").references(() => user.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("sales_return_settings_company_idx").on(t.companyId)]
);

export const customerReturns = pgTable(
  "customer_returns",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    rmaNumber: text("rma_number").notNull(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "restrict" }),
    salesOrderId: uuid("sales_order_id").references(() => salesOrders.id, { onDelete: "restrict" }),
    invoiceId: uuid("invoice_id").references(() => invoices.id, { onDelete: "restrict" }),
    shipmentId: uuid("shipment_id").references(() => shipments.id, { onDelete: "restrict" }),
    requestDate: date("request_date").notNull(),
    expectedReturnDate: date("expected_return_date"),
    returnReason: text("return_reason").notNull(),
    returnDescription: text("return_description"),
    settlementPreference: text("settlement_preference").notNull().default("CREDIT_NOTE"),
    currencyCode: text("currency_code").notNull().default("USD"),
    subtotalAmount: numeric("subtotal_amount", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    restockingFeeAmount: numeric("restocking_fee_amount", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    handlingFeeAmount: numeric("handling_fee_amount", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    taxAdjustmentAmount: numeric("tax_adjustment_amount", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    netCreditAmount: numeric("net_credit_amount", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    refundableBalance: numeric("refundable_balance", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    refundedAmount: numeric("refunded_amount", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    status: text("status").notNull().default("DRAFT"),
    rejectionReason: text("rejection_reason"),
    internalNotes: text("internal_notes"),
    creditNoteId: uuid("credit_note_id").references(() => creditNotes.id, { onDelete: "restrict" }),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    submittedByUserId: text("submitted_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    approvedByUserId: text("approved_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    approvedAt: timestamp("approved_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("customer_returns_company_rma_idx").on(t.companyId, t.rmaNumber),
    index("customer_returns_company_status_idx").on(t.companyId, t.status),
    index("customer_returns_company_customer_idx").on(t.companyId, t.customerId),
    index("customer_returns_company_invoice_idx").on(t.companyId, t.invoiceId),
  ]
);

export const customerReturnLines = pgTable(
  "customer_return_lines",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    returnId: uuid("return_id")
      .notNull()
      .references(() => customerReturns.id, { onDelete: "cascade" }),
    lineSequence: integer("line_sequence").notNull(),
    salesOrderLineId: uuid("sales_order_line_id").references(() => salesOrderLines.id, {
      onDelete: "set null",
    }),
    invoiceLineId: uuid("invoice_line_id").references(() => invoiceLines.id, {
      onDelete: "set null",
    }),
    shipmentLineId: uuid("shipment_line_id").references(() => shipmentLines.id, {
      onDelete: "set null",
    }),
    inventoryItemId: uuid("inventory_item_id").references(() => inventoryItems.id, {
      onDelete: "restrict",
    }),
    incomeAccountId: uuid("income_account_id").references(() => accounts.id, {
      onDelete: "restrict",
    }),
    description: text("description").notNull(),
    unitCode: text("unit_code").notNull().default("PCS"),
    originalQuantity: numeric("original_quantity", { precision: 19, scale: 4 }).notNull(),
    previouslyReturnedQuantity: numeric("previously_returned_quantity", {
      precision: 19,
      scale: 4,
    })
      .notNull()
      .default("0.0000"),
    requestedQuantity: numeric("requested_quantity", { precision: 19, scale: 4 }).notNull(),
    receivedQuantity: numeric("received_quantity", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    inspectedQuantity: numeric("inspected_quantity", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    restockedQuantity: numeric("restocked_quantity", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    quarantinedQuantity: numeric("quarantined_quantity", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    damagedQuantity: numeric("damaged_quantity", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    writtenOffQuantity: numeric("written_off_quantity", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    unitPrice: numeric("unit_price", { precision: 19, scale: 4 }).notNull(),
    taxRatePercent: numeric("tax_rate_percent", { precision: 7, scale: 4 })
      .notNull()
      .default("0.0000"),
    lineCreditSubtotal: numeric("line_credit_subtotal", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    lineTaxAmount: numeric("line_tax_amount", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    lineNetCredit: numeric("line_net_credit", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
  },
  (t) => [index("customer_return_lines_return_idx").on(t.returnId)]
);

export const returnReceipts = pgTable(
  "return_receipts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    receiptNumber: text("receipt_number").notNull(),
    returnId: uuid("return_id")
      .notNull()
      .references(() => customerReturns.id, { onDelete: "restrict" }),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => inventoryWarehouses.id, { onDelete: "restrict" }),
    shipmentId: uuid("shipment_id").references(() => shipments.id, { onDelete: "set null" }),
    receiptDate: date("receipt_date").notNull(),
    deliveryReference: text("delivery_reference"),
    notes: text("notes"),
    idempotencyKey: text("idempotency_key").notNull(),
    receivedByUserId: text("received_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("return_receipts_company_num_idx").on(t.companyId, t.receiptNumber),
    uniqueIndex("return_receipts_company_idem_idx").on(t.companyId, t.idempotencyKey),
    index("return_receipts_company_return_idx").on(t.companyId, t.returnId),
  ]
);

export const returnReceiptLines = pgTable(
  "return_receipt_lines",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    returnReceiptId: uuid("return_receipt_id")
      .notNull()
      .references(() => returnReceipts.id, { onDelete: "cascade" }),
    returnLineId: uuid("return_line_id")
      .notNull()
      .references(() => customerReturnLines.id, { onDelete: "restrict" }),
    receivedQuantity: numeric("received_quantity", { precision: 19, scale: 4 }).notNull(),
    damagedOnArrivalQuantity: numeric("damaged_on_arrival_quantity", {
      precision: 19,
      scale: 4,
    })
      .notNull()
      .default("0.0000"),
    missingQuantity: numeric("missing_quantity", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    notes: text("notes"),
  },
  (t) => [index("return_receipt_lines_rcpt_idx").on(t.returnReceiptId)]
);

export const returnInspections = pgTable(
  "return_inspections",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    returnId: uuid("return_id")
      .notNull()
      .references(() => customerReturns.id, { onDelete: "cascade" }),
    returnLineId: uuid("return_line_id")
      .notNull()
      .references(() => customerReturnLines.id, { onDelete: "restrict" }),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => inventoryWarehouses.id, { onDelete: "restrict" }),
    inspectionDate: date("inspection_date").notNull(),
    condition: text("condition").notNull().default("OPENED_GOOD"),
    disposition: text("disposition").notNull(),
    quantity: numeric("quantity", { precision: 19, scale: 4 }).notNull(),
    inventoryMovementId: uuid("inventory_movement_id").references(() => inventoryMovements.id, {
      onDelete: "restrict",
    }),
    writeOffMovementId: uuid("write_off_movement_id").references(() => inventoryMovements.id, {
      onDelete: "restrict",
    }),
    inspectionNotes: text("inspection_notes"),
    idempotencyKey: text("idempotency_key").notNull(),
    inspectedByUserId: text("inspected_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    approvedByUserId: text("approved_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("return_inspections_company_idem_idx").on(t.companyId, t.idempotencyKey),
    index("return_inspections_company_return_idx").on(t.companyId, t.returnId),
  ]
);

export const customerRefunds = pgTable(
  "customer_refunds",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    refundNumber: text("refund_number").notNull(),
    returnId: uuid("return_id").references(() => customerReturns.id, { onDelete: "restrict" }),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "restrict" }),
    invoiceId: uuid("invoice_id").references(() => invoices.id, { onDelete: "restrict" }),
    creditNoteId: uuid("credit_note_id")
      .notNull()
      .references(() => creditNotes.id, { onDelete: "restrict" }),
    originalPaymentId: uuid("original_payment_id").references(() => payments.id, {
      onDelete: "set null",
    }),
    cashBankAccountId: uuid("cash_bank_account_id").references(() => accounts.id, {
      onDelete: "restrict",
    }),
    refundMethod: text("refund_method").notNull().default("BANK_TRANSFER"),
    refundDate: date("refund_date").notNull(),
    currencyCode: text("currency_code").notNull().default("USD"),
    amount: numeric("amount", { precision: 19, scale: 4 }).notNull(),
    status: text("status").notNull().default("PENDING_APPROVAL"),
    externalReference: text("external_reference"),
    notes: text("notes"),
    journalEntryId: uuid("journal_entry_id").references(() => journalEntries.id, {
      onDelete: "restrict",
    }),
    reversalJournalEntryId: uuid("reversal_journal_entry_id").references(() => journalEntries.id, {
      onDelete: "restrict",
    }),
    idempotencyKey: text("idempotency_key").notNull(),
    requestedByUserId: text("requested_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    approvedByUserId: text("approved_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    processedByUserId: text("processed_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    reversedByUserId: text("reversed_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    reversalReason: text("reversal_reason"),
    processedAt: timestamp("processed_at"),
    reversedAt: timestamp("reversed_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("customer_refunds_company_num_idx").on(t.companyId, t.refundNumber),
    uniqueIndex("customer_refunds_company_idem_idx").on(t.companyId, t.idempotencyKey),
    index("customer_refunds_company_status_idx").on(t.companyId, t.status),
    index("customer_refunds_company_cn_idx").on(t.companyId, t.creditNoteId),
  ]
);
