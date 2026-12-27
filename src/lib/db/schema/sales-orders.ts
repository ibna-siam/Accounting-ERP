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
import { estimates, invoices } from "./sales";
import { companies } from "./tenancy";

export const SALES_ORDER_STATUSES = [
  "DRAFT",
  "SUBMITTED",
  "APPROVED",
  "CONFIRMED",
  "PARTIALLY_FULFILLED",
  "FULFILLED",
  "INVOICED",
  "CLOSED",
  "REJECTED",
  "CANCELLED",
] as const;
export type SalesOrderStatus = (typeof SALES_ORDER_STATUSES)[number];

export const SALES_ORDER_BILLING_STATUSES = [
  "UNINVOICED",
  "PARTIALLY_INVOICED",
  "FULLY_INVOICED",
] as const;
export type SalesOrderBillingStatus = (typeof SALES_ORDER_BILLING_STATUSES)[number];

export const RESERVATION_STATUSES = [
  "ACTIVE",
  "PARTIALLY_CONSUMED",
  "CONSUMED",
  "RELEASED",
  "EXPIRED",
] as const;
export type ReservationStatus = (typeof RESERVATION_STATUSES)[number];

export const PICK_LIST_STATUSES = ["OPEN", "IN_PROGRESS", "COMPLETED", "CANCELLED"] as const;
export type PickListStatus = (typeof PICK_LIST_STATUSES)[number];

export const PACKAGE_STATUSES = ["PACKING", "PACKED", "SHIPPED"] as const;
export type PackageStatus = (typeof PACKAGE_STATUSES)[number];

export const SHIPMENT_STATUSES = [
  "DRAFT",
  "DISPATCHED",
  "DELIVERED",
  "FAILED",
  "RETURNED",
] as const;
export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number];

export const salesOrderSettings = pgTable(
  "sales_order_settings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    orderPrefix: text("order_prefix").notNull().default("SO-"),
    nextOrderNumber: integer("next_order_number").notNull().default(1),
    pickListPrefix: text("pick_list_prefix").notNull().default("PICK-"),
    nextPickListNumber: integer("next_pick_list_number").notNull().default(1),
    shipmentPrefix: text("shipment_prefix").notNull().default("SHP-"),
    nextShipmentNumber: integer("next_shipment_number").notNull().default(1),
    requireOrderApproval: boolean("require_order_approval").notNull().default(true),
    allowSelfApproval: boolean("allow_self_approval").notNull().default(false),
    autoReserveOnConfirm: boolean("auto_reserve_on_confirm").notNull().default(true),
    reservationExpiryDays: integer("reservation_expiry_days"),
    updatedByUserId: text("updated_by_user_id").references(() => user.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("sales_order_settings_company_idx").on(t.companyId)]
);

export const salesOrders = pgTable(
  "sales_orders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    orderNumber: text("order_number").notNull(),
    amendmentNumber: integer("amendment_number").notNull().default(1),
    parentOrderId: uuid("parent_order_id"),
    amendmentReason: text("amendment_reason"),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "restrict" }),
    estimateId: uuid("estimate_id").references(() => estimates.id, { onDelete: "set null" }),
    warehouseId: uuid("warehouse_id").references(() => inventoryWarehouses.id, {
      onDelete: "set null",
    }),
    orderDate: date("order_date").notNull(),
    requestedDeliveryDate: date("requested_delivery_date"),
    expectedDeliveryDate: date("expected_delivery_date"),
    currencyCode: text("currency_code").notNull().default("USD"),
    subtotal: numeric("subtotal", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    discountTotal: numeric("discount_total", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    taxTotal: numeric("tax_total", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    shippingCharge: numeric("shipping_charge", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    totalAmount: numeric("total_amount", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    status: text("status").notNull().default("DRAFT"),
    billingStatus: text("billing_status").notNull().default("UNINVOICED"),
    customerSnapshot: jsonb("customer_snapshot").$type<Record<string, unknown>>().notNull().default({}),
    deliveryAddressSnapshot: jsonb("delivery_address_snapshot")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    internalNotes: text("internal_notes"),
    customerNotes: text("customer_notes"),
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
    confirmedByUserId: text("confirmed_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    confirmedAt: timestamp("confirmed_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("sales_orders_company_num_amend_idx").on(
      t.companyId,
      t.orderNumber,
      t.amendmentNumber
    ),
    index("sales_orders_company_status_idx").on(t.companyId, t.status),
    index("sales_orders_company_customer_idx").on(t.companyId, t.customerId),
  ]
);

export const salesOrderLines = pgTable(
  "sales_order_lines",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    orderId: uuid("order_id")
      .notNull()
      .references(() => salesOrders.id, { onDelete: "cascade" }),
    lineSequence: integer("line_sequence").notNull(),
    inventoryItemId: uuid("inventory_item_id").references(() => inventoryItems.id, {
      onDelete: "restrict",
    }),
    incomeAccountId: uuid("income_account_id").references(() => accounts.id, {
      onDelete: "restrict",
    }),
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
    quantityReserved: numeric("quantity_reserved", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    quantityPicked: numeric("quantity_picked", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    quantityPacked: numeric("quantity_packed", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    quantityShipped: numeric("quantity_shipped", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    quantityInvoiced: numeric("quantity_invoiced", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
  },
  (t) => [index("sales_order_lines_order_idx").on(t.orderId)]
);

export const stockReservations = pgTable(
  "stock_reservations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    orderId: uuid("order_id")
      .notNull()
      .references(() => salesOrders.id, { onDelete: "cascade" }),
    orderLineId: uuid("order_line_id")
      .notNull()
      .references(() => salesOrderLines.id, { onDelete: "cascade" }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => inventoryItems.id, { onDelete: "restrict" }),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => inventoryWarehouses.id, { onDelete: "restrict" }),
    quantityReserved: numeric("quantity_reserved", { precision: 19, scale: 4 }).notNull(),
    quantityReleased: numeric("quantity_released", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    quantityConsumed: numeric("quantity_consumed", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    status: text("status").notNull().default("ACTIVE"),
    expiresAt: timestamp("expires_at"),
    idempotencyKey: text("idempotency_key").notNull(),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    releasedByUserId: text("released_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    releasedAt: timestamp("released_at"),
    releaseReason: text("release_reason"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("stock_reservations_company_idem_idx").on(t.companyId, t.idempotencyKey),
    index("stock_reservations_company_order_idx").on(t.companyId, t.orderId),
    index("stock_reservations_company_item_wh_idx").on(t.companyId, t.itemId, t.warehouseId, t.status),
  ]
);

export const pickLists = pgTable(
  "pick_lists",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    pickNumber: text("pick_number").notNull(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => salesOrders.id, { onDelete: "restrict" }),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => inventoryWarehouses.id, { onDelete: "restrict" }),
    status: text("status").notNull().default("OPEN"),
    assignedToUserId: text("assigned_to_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    notes: text("notes"),
    completedAt: timestamp("completed_at"),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("pick_lists_company_num_idx").on(t.companyId, t.pickNumber),
    index("pick_lists_company_order_idx").on(t.companyId, t.orderId),
  ]
);

export const pickListLines = pgTable(
  "pick_list_lines",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    pickListId: uuid("pick_list_id")
      .notNull()
      .references(() => pickLists.id, { onDelete: "cascade" }),
    orderLineId: uuid("order_line_id")
      .notNull()
      .references(() => salesOrderLines.id, { onDelete: "restrict" }),
    itemId: uuid("item_id").references(() => inventoryItems.id, { onDelete: "restrict" }),
    description: text("description").notNull(),
    quantityToPick: numeric("quantity_to_pick", { precision: 19, scale: 4 }).notNull(),
    quantityPicked: numeric("quantity_picked", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    shortageQuantity: numeric("shortage_quantity", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    notes: text("notes"),
  },
  (t) => [index("pick_list_lines_pick_idx").on(t.pickListId)]
);

export const shipments = pgTable(
  "shipments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    shipmentNumber: text("shipment_number").notNull(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => salesOrders.id, { onDelete: "restrict" }),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "restrict" }),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => inventoryWarehouses.id, { onDelete: "restrict" }),
    shipmentDate: date("shipment_date").notNull(),
    carrierName: text("carrier_name"),
    deliveryMethod: text("delivery_method"),
    trackingNumber: text("tracking_number"),
    deliveryAddressSnapshot: jsonb("delivery_address_snapshot")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    status: text("status").notNull().default("DISPATCHED"),
    deliveredAt: timestamp("delivered_at"),
    deliveryConfirmationNotes: text("delivery_confirmation_notes"),
    exceptionReason: text("exception_reason"),
    dispatchedByUserId: text("dispatched_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    idempotencyKey: text("idempotency_key").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("shipments_company_num_idx").on(t.companyId, t.shipmentNumber),
    uniqueIndex("shipments_company_idem_idx").on(t.companyId, t.idempotencyKey),
    index("shipments_company_order_idx").on(t.companyId, t.orderId),
  ]
);

export const shipmentPackages = pgTable(
  "shipment_packages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    orderId: uuid("order_id")
      .notNull()
      .references(() => salesOrders.id, { onDelete: "cascade" }),
    shipmentId: uuid("shipment_id").references(() => shipments.id, { onDelete: "set null" }),
    packageNumber: text("package_number").notNull(),
    status: text("status").notNull().default("PACKED"),
    weightKg: numeric("weight_kg", { precision: 12, scale: 4 }),
    dimensionsText: text("dimensions_text"),
    items: jsonb("items")
      .$type<Array<{ orderLineId: string; description: string; quantity: string }>>()
      .notNull()
      .default([]),
    packedByUserId: text("packed_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    packedAt: timestamp("packed_at").defaultNow().notNull(),
  },
  (t) => [index("shipment_packages_order_idx").on(t.orderId)]
);

export const shipmentLines = pgTable(
  "shipment_lines",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    shipmentId: uuid("shipment_id")
      .notNull()
      .references(() => shipments.id, { onDelete: "cascade" }),
    orderLineId: uuid("order_line_id")
      .notNull()
      .references(() => salesOrderLines.id, { onDelete: "restrict" }),
    inventoryItemId: uuid("inventory_item_id").references(() => inventoryItems.id, {
      onDelete: "restrict",
    }),
    description: text("description").notNull(),
    quantityShipped: numeric("quantity_shipped", { precision: 19, scale: 4 }).notNull(),
    quantityInvoiced: numeric("quantity_invoiced", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    inventoryMovementId: uuid("inventory_movement_id").references(() => inventoryMovements.id, {
      onDelete: "restrict",
    }),
  },
  (t) => [index("shipment_lines_shipment_idx").on(t.shipmentId)]
);

export const salesOrderInvoices = pgTable(
  "sales_order_invoices",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    orderId: uuid("order_id")
      .notNull()
      .references(() => salesOrders.id, { onDelete: "restrict" }),
    shipmentId: uuid("shipment_id").references(() => shipments.id, { onDelete: "set null" }),
    invoiceId: uuid("invoice_id")
      .notNull()
      .references(() => invoices.id, { onDelete: "restrict" }),
    invoicedAmount: numeric("invoiced_amount", { precision: 19, scale: 4 }).notNull(),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("sales_order_invoices_order_inv_idx").on(t.companyId, t.orderId, t.invoiceId),
    index("sales_order_invoices_order_idx").on(t.companyId, t.orderId),
  ]
);
