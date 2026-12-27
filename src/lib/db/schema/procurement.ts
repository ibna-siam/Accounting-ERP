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
import { accounts } from "./accounting";
import { user } from "./auth";
import { contacts } from "./contacts";
import { inventoryItems, inventoryMovements, inventoryWarehouses } from "./inventory";
import { supplierBills } from "./purchases";
import { companies } from "./tenancy";

export const REQUISITION_STATUSES = [
  "DRAFT",
  "SUBMITTED",
  "APPROVED",
  "REJECTED",
  "CONVERTED",
  "CANCELLED",
] as const;
export type RequisitionStatus = (typeof REQUISITION_STATUSES)[number];

export const RFQ_STATUSES = [
  "DRAFT",
  "SENT",
  "PARTIALLY_RESPONDED",
  "COMPLETED",
  "CANCELLED",
] as const;
export type RfqStatus = (typeof RFQ_STATUSES)[number];

export const QUOTATION_STATUSES = ["RECORDED", "SELECTED", "REJECTED"] as const;
export type QuotationStatus = (typeof QUOTATION_STATUSES)[number];

export const PO_STATUSES = [
  "DRAFT",
  "SUBMITTED",
  "APPROVED",
  "ISSUED",
  "PARTIALLY_RECEIVED",
  "RECEIVED",
  "CLOSED",
  "REJECTED",
  "CANCELLED",
] as const;
export type PoStatus = (typeof PO_STATUSES)[number];

export const PO_BILLING_STATUSES = ["UNBILLED", "PARTIALLY_BILLED", "FULLY_BILLED"] as const;
export type PoBillingStatus = (typeof PO_BILLING_STATUSES)[number];

export const GRN_STATUSES = ["POSTED", "REVERSED"] as const;
export type GrnStatus = (typeof GRN_STATUSES)[number];

export const MATCH_STATUSES = [
  "MATCHED",
  "PARTIALLY_MATCHED",
  "QUANTITY_MISMATCH",
  "PRICE_MISMATCH",
  "OVER_BILLED",
  "EXCEPTION_APPROVED",
] as const;
export type MatchStatus = (typeof MATCH_STATUSES)[number];

export const procurementSettings = pgTable(
  "procurement_settings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    poPrefix: text("po_prefix").notNull().default("PO-"),
    nextPoNumber: integer("next_po_number").notNull().default(1),
    requisitionPrefix: text("requisition_prefix").notNull().default("REQ-"),
    nextRequisitionNumber: integer("next_requisition_number").notNull().default(1),
    rfqPrefix: text("rfq_prefix").notNull().default("RFQ-"),
    nextRfqNumber: integer("next_rfq_number").notNull().default(1),
    grnPrefix: text("grn_prefix").notNull().default("GRN-"),
    nextGrnNumber: integer("next_grn_number").notNull().default(1),
    requirePoApproval: boolean("require_po_approval").notNull().default(true),
    allowSelfApproval: boolean("allow_self_approval").notNull().default(false),
    elevatedApprovalThreshold: numeric("elevated_approval_threshold", { precision: 19, scale: 4 })
      .notNull()
      .default("10000.0000"),
    allowOverDelivery: boolean("allow_over_delivery").notNull().default(false),
    qtyTolerancePercent: numeric("qty_tolerance_percent", { precision: 7, scale: 4 })
      .notNull()
      .default("0.0000"),
    priceTolerancePercent: numeric("price_tolerance_percent", { precision: 7, scale: 4 })
      .notNull()
      .default("2.0000"),
    amountToleranceValue: numeric("amount_tolerance_value", { precision: 19, scale: 4 })
      .notNull()
      .default("5.0000"),
    enforceBudgetCommitments: boolean("enforce_budget_commitments").notNull().default(true),
    updatedByUserId: text("updated_by_user_id").references(() => user.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("procurement_settings_company_idx").on(t.companyId)]
);

export const purchaseRequisitions = pgTable(
  "purchase_requisitions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    requisitionNumber: text("requisition_number").notNull(),
    requestedByUserId: text("requested_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    department: text("department").notNull().default(""),
    requisitionDate: date("requisition_date").notNull(),
    requiredDate: date("required_date").notNull(),
    preferredSupplierId: uuid("preferred_supplier_id").references(() => contacts.id, {
      onDelete: "set null",
    }),
    currencyCode: text("currency_code").notNull().default("USD"),
    estimatedTotal: numeric("estimated_total", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    justification: text("justification"),
    notes: text("notes"),
    status: text("status").notNull().default("DRAFT"),
    approvedByUserId: text("approved_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    approvedAt: timestamp("approved_at"),
    rejectionReason: text("rejection_reason"),
    convertedPoId: uuid("converted_po_id"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("purchase_requisitions_company_num_idx").on(t.companyId, t.requisitionNumber),
    index("purchase_requisitions_company_status_idx").on(t.companyId, t.status),
  ]
);

export const purchaseRequisitionLines = pgTable(
  "purchase_requisition_lines",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    requisitionId: uuid("requisition_id")
      .notNull()
      .references(() => purchaseRequisitions.id, { onDelete: "cascade" }),
    lineSequence: integer("line_sequence").notNull(),
    inventoryItemId: uuid("inventory_item_id").references(() => inventoryItems.id, {
      onDelete: "set null",
    }),
    expenseAccountId: uuid("expense_account_id").references(() => accounts.id, {
      onDelete: "set null",
    }),
    description: text("description").notNull(),
    quantity: numeric("quantity", { precision: 19, scale: 4 }).notNull(),
    unitCode: text("unit_code").notNull().default("PCS"),
    estimatedUnitCost: numeric("estimated_unit_cost", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    estimatedTotal: numeric("estimated_total", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
  },
  (t) => [index("purchase_requisition_lines_req_idx").on(t.requisitionId)]
);

export const supplierQuotationRequests = pgTable(
  "supplier_quotation_requests",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    rfqNumber: text("rfq_number").notNull(),
    requisitionId: uuid("requisition_id").references(() => purchaseRequisitions.id, {
      onDelete: "set null",
    }),
    title: text("title").notNull(),
    requestDate: date("request_date").notNull(),
    responseDeadline: date("response_deadline").notNull(),
    requiredDeliveryDate: date("required_delivery_date"),
    terms: text("terms"),
    status: text("status").notNull().default("DRAFT"),
    invitedSupplierIds: jsonb("invited_supplier_ids").$type<string[]>().notNull().default([]),
    requestedItems: jsonb("requested_items")
      .$type<
        Array<{
          inventoryItemId?: string | null;
          description: string;
          quantity: string;
          unitCode: string;
        }>
      >()
      .notNull()
      .default([]),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("supplier_rfq_company_num_idx").on(t.companyId, t.rfqNumber),
    index("supplier_rfq_company_status_idx").on(t.companyId, t.status),
  ]
);

export const supplierQuotations = pgTable(
  "supplier_quotations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    rfqId: uuid("rfq_id").references(() => supplierQuotationRequests.id, { onDelete: "set null" }),
    supplierId: uuid("supplier_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "restrict" }),
    quotationReference: text("quotation_reference").notNull(),
    quotationDate: date("quotation_date").notNull(),
    validUntil: date("valid_until"),
    currencyCode: text("currency_code").notNull().default("USD"),
    subtotal: numeric("subtotal", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    discountTotal: numeric("discount_total", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    taxTotal: numeric("tax_total", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    deliveryCharge: numeric("delivery_charge", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    totalAmount: numeric("total_amount", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    estimatedDeliveryDays: integer("estimated_delivery_days"),
    paymentTermsDays: integer("payment_terms_days"),
    status: text("status").notNull().default("RECORDED"),
    selectionJustification: text("selection_justification"),
    selectedByUserId: text("selected_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    notes: text("notes"),
    lines: jsonb("lines")
      .$type<
        Array<{
          inventoryItemId?: string | null;
          description: string;
          quantity: string;
          unitCode: string;
          unitPrice: string;
          discountAmount: string;
          taxAmount: string;
          lineTotal: string;
        }>
      >()
      .notNull()
      .default([]),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("supplier_quotations_company_rfq_idx").on(t.companyId, t.rfqId),
    index("supplier_quotations_company_supplier_idx").on(t.companyId, t.supplierId),
  ]
);

export const purchaseOrders = pgTable(
  "purchase_orders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    poNumber: text("po_number").notNull(),
    revisionNumber: integer("revision_number").notNull().default(1),
    parentPoId: uuid("parent_po_id"),
    revisionReason: text("revision_reason"),
    supplierId: uuid("supplier_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "restrict" }),
    requisitionId: uuid("requisition_id").references(() => purchaseRequisitions.id, {
      onDelete: "set null",
    }),
    quotationId: uuid("quotation_id").references(() => supplierQuotations.id, {
      onDelete: "set null",
    }),
    warehouseId: uuid("warehouse_id").references(() => inventoryWarehouses.id, {
      onDelete: "set null",
    }),
    orderDate: date("order_date").notNull(),
    expectedDeliveryDate: date("expected_delivery_date"),
    currencyCode: text("currency_code").notNull().default("USD"),
    paymentTermsDays: integer("payment_terms_days").notNull().default(30),
    subtotal: numeric("subtotal", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    discountTotal: numeric("discount_total", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    taxTotal: numeric("tax_total", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    shippingCharge: numeric("shipping_charge", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    totalAmount: numeric("total_amount", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    receivedValue: numeric("received_value", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    billedValue: numeric("billed_value", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    openCommitmentAmount: numeric("open_commitment_amount", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    status: text("status").notNull().default("DRAFT"),
    billingStatus: text("billing_status").notNull().default("UNBILLED"),
    supplierAcceptanceStatus: text("supplier_acceptance_status").notNull().default("PENDING"),
    notes: text("notes"),
    terms: text("terms"),
    rejectionReason: text("rejection_reason"),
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
    issuedByUserId: text("issued_by_user_id").references(() => user.id, { onDelete: "set null" }),
    issuedAt: timestamp("issued_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("purchase_orders_company_num_rev_idx").on(
      t.companyId,
      t.poNumber,
      t.revisionNumber
    ),
    index("purchase_orders_company_status_idx").on(t.companyId, t.status),
    index("purchase_orders_company_supplier_idx").on(t.companyId, t.supplierId),
  ]
);

export const purchaseOrderLines = pgTable(
  "purchase_order_lines",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    poId: uuid("po_id")
      .notNull()
      .references(() => purchaseOrders.id, { onDelete: "cascade" }),
    lineSequence: integer("line_sequence").notNull(),
    inventoryItemId: uuid("inventory_item_id").references(() => inventoryItems.id, {
      onDelete: "restrict",
    }),
    accountId: uuid("account_id").references(() => accounts.id, { onDelete: "restrict" }),
    description: text("description").notNull(),
    quantityOrdered: numeric("quantity_ordered", { precision: 19, scale: 4 }).notNull(),
    unitCode: text("unit_code").notNull().default("PCS"),
    unitPrice: numeric("unit_price", { precision: 19, scale: 4 }).notNull(),
    discountAmount: numeric("discount_amount", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    taxRatePercent: numeric("tax_rate_percent", { precision: 7, scale: 4 })
      .notNull()
      .default("0.0000"),
    taxAmount: numeric("tax_amount", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    lineTotal: numeric("line_total", { precision: 19, scale: 4 }).notNull(),
    quantityReceived: numeric("quantity_received", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    quantityBilled: numeric("quantity_billed", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
  },
  (t) => [index("purchase_order_lines_po_idx").on(t.poId)]
);

export const purchaseOrderApprovals = pgTable(
  "purchase_order_approvals",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    poId: uuid("po_id")
      .notNull()
      .references(() => purchaseOrders.id, { onDelete: "cascade" }),
    stepNumber: integer("step_number").notNull().default(1),
    decision: text("decision").notNull(),
    actorUserId: text("actor_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    comments: text("comments"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("purchase_order_approvals_po_idx").on(t.poId)]
);

export const goodsReceipts = pgTable(
  "goods_receipts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    grnNumber: text("grn_number").notNull(),
    poId: uuid("po_id")
      .notNull()
      .references(() => purchaseOrders.id, { onDelete: "restrict" }),
    supplierId: uuid("supplier_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "restrict" }),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => inventoryWarehouses.id, { onDelete: "restrict" }),
    receiptDate: date("receipt_date").notNull(),
    deliveryNoteReference: text("delivery_note_reference"),
    status: text("status").notNull().default("POSTED"),
    totalReceivedValue: numeric("total_received_value", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    notes: text("notes"),
    receivedByUserId: text("received_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    inspectedByUserId: text("inspected_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    idempotencyKey: text("idempotency_key").notNull(),
    reversedAt: timestamp("reversed_at"),
    reversalReason: text("reversal_reason"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("goods_receipts_company_num_idx").on(t.companyId, t.grnNumber),
    uniqueIndex("goods_receipts_company_idem_idx").on(t.companyId, t.idempotencyKey),
    index("goods_receipts_company_po_idx").on(t.companyId, t.poId),
  ]
);

export const goodsReceiptLines = pgTable(
  "goods_receipt_lines",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    grnId: uuid("grn_id")
      .notNull()
      .references(() => goodsReceipts.id, { onDelete: "cascade" }),
    poLineId: uuid("po_line_id")
      .notNull()
      .references(() => purchaseOrderLines.id, { onDelete: "restrict" }),
    inventoryItemId: uuid("inventory_item_id").references(() => inventoryItems.id, {
      onDelete: "restrict",
    }),
    description: text("description").notNull(),
    quantityReceived: numeric("quantity_received", { precision: 19, scale: 4 }).notNull(),
    quantityAccepted: numeric("quantity_accepted", { precision: 19, scale: 4 }).notNull(),
    quantityRejected: numeric("quantity_rejected", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    unitCost: numeric("unit_cost", { precision: 19, scale: 4 }).notNull(),
    totalValue: numeric("total_value", { precision: 19, scale: 4 }).notNull(),
    inventoryMovementId: uuid("inventory_movement_id").references(() => inventoryMovements.id, {
      onDelete: "restrict",
    }),
    notes: text("notes"),
  },
  (t) => [index("goods_receipt_lines_grn_idx").on(t.grnId)]
);

export const threeWayMatches = pgTable(
  "three_way_matches",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    poId: uuid("po_id")
      .notNull()
      .references(() => purchaseOrders.id, { onDelete: "restrict" }),
    grnId: uuid("grn_id").references(() => goodsReceipts.id, { onDelete: "set null" }),
    billId: uuid("bill_id")
      .notNull()
      .references(() => supplierBills.id, { onDelete: "restrict" }),
    status: text("status").notNull(),
    orderedQty: numeric("ordered_qty", { precision: 19, scale: 4 }).notNull(),
    receivedQty: numeric("received_qty", { precision: 19, scale: 4 }).notNull(),
    billedQty: numeric("billed_qty", { precision: 19, scale: 4 }).notNull(),
    poAmount: numeric("po_amount", { precision: 19, scale: 4 }).notNull(),
    billAmount: numeric("bill_amount", { precision: 19, scale: 4 }).notNull(),
    quantityVariance: numeric("quantity_variance", { precision: 19, scale: 4 }).notNull(),
    amountVariance: numeric("amount_variance", { precision: 19, scale: 4 }).notNull(),
    withinTolerance: boolean("within_tolerance").notNull().default(false),
    exceptionReason: text("exception_reason"),
    resolvedByUserId: text("resolved_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    resolvedAt: timestamp("resolved_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("three_way_matches_company_po_bill_idx").on(t.companyId, t.poId, t.billId),
    index("three_way_matches_company_status_idx").on(t.companyId, t.status),
  ]
);
