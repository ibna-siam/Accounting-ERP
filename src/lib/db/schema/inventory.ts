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
import { companies } from "./tenancy";

export const INVENTORY_ITEM_TYPES = ["INVENTORY", "NON_INVENTORY", "SERVICE"] as const;
export type InventoryItemType = (typeof INVENTORY_ITEM_TYPES)[number];

export const INVENTORY_VALUATION_METHODS = ["FIFO", "WEIGHTED_AVERAGE"] as const;
export type InventoryValuationMethod = (typeof INVENTORY_VALUATION_METHODS)[number];

export const INVENTORY_MOVEMENT_TYPES = [
  "OPENING_STOCK",
  "PURCHASE_RECEIPT",
  "SALES_ISSUE",
  "CUSTOMER_RETURN",
  "SUPPLIER_RETURN",
  "ADJUSTMENT_INCREASE",
  "ADJUSTMENT_DECREASE",
  "TRANSFER_OUT",
  "TRANSFER_IN",
  "WRITE_OFF",
  "REVERSAL",
] as const;
export type InventoryMovementType = (typeof INVENTORY_MOVEMENT_TYPES)[number];

export const INVENTORY_SOURCE_TYPES = [
  "OPENING_BALANCE",
  "SUPPLIER_BILL",
  "DIRECT_RECEIPT",
  "INVOICE",
  "DIRECT_ISSUE",
  "CREDIT_NOTE",
  "SUPPLIER_CREDIT_NOTE",
  "ADJUSTMENT",
  "TRANSFER",
  "STOCK_COUNT",
  "REVERSAL",
] as const;
export type InventorySourceType = (typeof INVENTORY_SOURCE_TYPES)[number];

export const INVENTORY_TRANSFER_STATUSES = [
  "DRAFT",
  "IN_TRANSIT",
  "COMPLETED",
  "CANCELLED",
] as const;
export type InventoryTransferStatus = (typeof INVENTORY_TRANSFER_STATUSES)[number];

export const INVENTORY_COUNT_STATUSES = [
  "DRAFT",
  "SUBMITTED",
  "APPROVED",
  "POSTED",
  "REJECTED",
] as const;
export type InventoryCountStatus = (typeof INVENTORY_COUNT_STATUSES)[number];

export const inventoryWarehouses = pgTable(
  "inventory_warehouses",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    address: text("address"),
    contactName: text("contact_name"),
    contactPhone: text("contact_phone"),
    isDefault: boolean("is_default").notNull().default(false),
    isActive: boolean("is_active").notNull().default(true),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("inventory_warehouses_company_code_idx").on(t.companyId, t.code),
    index("inventory_warehouses_company_active_idx").on(t.companyId, t.isActive),
  ]
);

export const inventorySettings = pgTable(
  "inventory_settings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    inventoryEnabled: boolean("inventory_enabled").notNull().default(true),
    defaultValuationMethod: text("default_valuation_method").notNull().default("FIFO"),
    defaultWarehouseId: uuid("default_warehouse_id").references(() => inventoryWarehouses.id, {
      onDelete: "set null",
    }),
    allowNegativeStock: boolean("allow_negative_stock").notNull().default(false),
    requireAdjustmentApproval: boolean("require_adjustment_approval").notNull().default(true),
    defaultInventoryAssetAccountId: uuid("default_inventory_asset_account_id").references(
      () => accounts.id,
      { onDelete: "set null" }
    ),
    defaultCogsAccountId: uuid("default_cogs_account_id").references(() => accounts.id, {
      onDelete: "set null",
    }),
    defaultSalesAccountId: uuid("default_sales_account_id").references(() => accounts.id, {
      onDelete: "set null",
    }),
    defaultAdjustmentAccountId: uuid("default_adjustment_account_id").references(
      () => accounts.id,
      { onDelete: "set null" }
    ),
    defaultOpeningEquityAccountId: uuid("default_opening_equity_account_id").references(
      () => accounts.id,
      { onDelete: "set null" }
    ),
    itemPrefix: text("item_prefix").notNull().default("ITEM-"),
    nextItemNumber: integer("next_item_number").notNull().default(1),
    transferPrefix: text("transfer_prefix").notNull().default("TRF-"),
    nextTransferNumber: integer("next_transfer_number").notNull().default(1),
    countPrefix: text("count_prefix").notNull().default("CNT-"),
    nextCountNumber: integer("next_count_number").notNull().default(1),
    adjustmentPrefix: text("adjustment_prefix").notNull().default("ADJ-"),
    nextAdjustmentNumber: integer("next_adjustment_number").notNull().default(1),
    updatedByUserId: text("updated_by_user_id").references(() => user.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("inventory_settings_company_idx").on(t.companyId)]
);

export const inventoryUnits = pgTable(
  "inventory_units",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    symbol: text("symbol").notNull(),
    decimalPrecision: integer("decimal_precision").notNull().default(2),
    baseUnitId: uuid("base_unit_id"),
    conversionFactor: numeric("conversion_factor", { precision: 19, scale: 6 })
      .notNull()
      .default("1.000000"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("inventory_units_company_code_idx").on(t.companyId, t.code)]
);

export const inventoryCategories = pgTable(
  "inventory_categories",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    parentCategoryId: uuid("parent_category_id"),
    defaultInventoryAccountId: uuid("default_inventory_account_id").references(() => accounts.id, {
      onDelete: "set null",
    }),
    defaultCogsAccountId: uuid("default_cogs_account_id").references(() => accounts.id, {
      onDelete: "set null",
    }),
    defaultSalesAccountId: uuid("default_sales_account_id").references(() => accounts.id, {
      onDelete: "set null",
    }),
    defaultPurchaseAccountId: uuid("default_purchase_account_id").references(() => accounts.id, {
      onDelete: "set null",
    }),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("inventory_categories_company_code_idx").on(t.companyId, t.code)]
);

export const inventoryItems = pgTable(
  "inventory_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    sku: text("sku").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    itemType: text("item_type").notNull().default("INVENTORY"),
    valuationMethod: text("valuation_method").notNull().default("FIFO"),
    categoryId: uuid("category_id").references(() => inventoryCategories.id, {
      onDelete: "set null",
    }),
    baseUnitId: uuid("base_unit_id").references(() => inventoryUnits.id, {
      onDelete: "set null",
    }),
    baseUnitCode: text("base_unit_code").notNull().default("PCS"),
    barcode: text("barcode"),
    manufacturer: text("manufacturer"),
    model: text("model"),
    purchaseDescription: text("purchase_description"),
    salesDescription: text("sales_description"),
    inventoryAssetAccountId: uuid("inventory_asset_account_id").references(() => accounts.id, {
      onDelete: "restrict",
    }),
    cogsAccountId: uuid("cogs_account_id").references(() => accounts.id, {
      onDelete: "restrict",
    }),
    salesRevenueAccountId: uuid("sales_revenue_account_id").references(() => accounts.id, {
      onDelete: "restrict",
    }),
    purchaseExpenseAccountId: uuid("purchase_expense_account_id").references(() => accounts.id, {
      onDelete: "restrict",
    }),
    preferredSupplierId: uuid("preferred_supplier_id").references(() => contacts.id, {
      onDelete: "set null",
    }),
    reorderThreshold: numeric("reorder_threshold", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    reorderQuantity: numeric("reorder_quantity", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    defaultCost: numeric("default_cost", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    sellingPrice: numeric("selling_price", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    isActive: boolean("is_active").notNull().default(true),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("inventory_items_company_sku_idx").on(t.companyId, t.sku),
    index("inventory_items_company_type_active_idx").on(t.companyId, t.itemType, t.isActive),
  ]
);

export const inventoryStockBalances = pgTable(
  "inventory_stock_balances",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => inventoryItems.id, { onDelete: "restrict" }),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => inventoryWarehouses.id, { onDelete: "restrict" }),
    quantityOnHand: numeric("quantity_on_hand", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    quantityReserved: numeric("quantity_reserved", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    averageUnitCost: numeric("average_unit_cost", { precision: 20, scale: 8 })
      .notNull()
      .default("0.00000000"),
    totalValue: numeric("total_value", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    lastMovementAt: timestamp("last_movement_at"),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("inventory_stock_balances_company_item_wh_idx").on(
      t.companyId,
      t.itemId,
      t.warehouseId
    ),
    index("inventory_stock_balances_company_wh_idx").on(t.companyId, t.warehouseId),
  ]
);

export const inventoryMovements = pgTable(
  "inventory_movements",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => inventoryItems.id, { onDelete: "restrict" }),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => inventoryWarehouses.id, { onDelete: "restrict" }),
    movementType: text("movement_type").notNull(),
    transactionDate: date("transaction_date").notNull(),
    quantityDelta: numeric("quantity_delta", { precision: 19, scale: 4 }).notNull(),
    baseUnitCode: text("base_unit_code").notNull().default("PCS"),
    unitCost: numeric("unit_cost", { precision: 20, scale: 8 }).notNull().default("0.00000000"),
    totalCost: numeric("total_cost", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    runningQuantity: numeric("running_quantity", { precision: 19, scale: 4 }).notNull(),
    valuationMethod: text("valuation_method").notNull(),
    sourceType: text("source_type").notNull(),
    sourceId: text("source_id"),
    sourceLineId: text("source_line_id"),
    referenceNumber: text("reference_number"),
    notes: text("notes"),
    journalEntryId: uuid("journal_entry_id").references(() => journalEntries.id, {
      onDelete: "restrict",
    }),
    relatedMovementId: uuid("related_movement_id"),
    idempotencyKey: text("idempotency_key").notNull(),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("inventory_movements_company_idem_idx").on(t.companyId, t.idempotencyKey),
    index("inventory_movements_company_item_date_idx").on(
      t.companyId,
      t.itemId,
      t.transactionDate
    ),
    index("inventory_movements_company_source_idx").on(t.companyId, t.sourceType, t.sourceId),
  ]
);

export const inventoryCostLayers = pgTable(
  "inventory_cost_layers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => inventoryItems.id, { onDelete: "restrict" }),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => inventoryWarehouses.id, { onDelete: "restrict" }),
    receiptMovementId: uuid("receipt_movement_id")
      .notNull()
      .references(() => inventoryMovements.id, { onDelete: "restrict" }),
    receiptDate: date("receipt_date").notNull(),
    originalQuantity: numeric("original_quantity", { precision: 19, scale: 4 }).notNull(),
    remainingQuantity: numeric("remaining_quantity", { precision: 19, scale: 4 }).notNull(),
    unitCost: numeric("unit_cost", { precision: 20, scale: 8 }).notNull(),
    remainingValue: numeric("remaining_value", { precision: 19, scale: 4 }).notNull(),
    status: text("status").notNull().default("OPEN"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    index("inventory_cost_layers_fifo_lookup_idx").on(
      t.companyId,
      t.itemId,
      t.warehouseId,
      t.status,
      t.receiptDate,
      t.createdAt
    ),
  ]
);

export const inventoryTransfers = pgTable(
  "inventory_transfers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    transferNumber: text("transfer_number").notNull(),
    sourceWarehouseId: uuid("source_warehouse_id")
      .notNull()
      .references(() => inventoryWarehouses.id, { onDelete: "restrict" }),
    destinationWarehouseId: uuid("destination_warehouse_id")
      .notNull()
      .references(() => inventoryWarehouses.id, { onDelete: "restrict" }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => inventoryItems.id, { onDelete: "restrict" }),
    quantity: numeric("quantity", { precision: 19, scale: 4 }).notNull(),
    transferDate: date("transfer_date").notNull(),
    status: text("status").notNull().default("IN_TRANSIT"),
    unitCost: numeric("unit_cost", { precision: 20, scale: 8 }).notNull().default("0.00000000"),
    totalValue: numeric("total_value", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    outMovementId: uuid("out_movement_id").references(() => inventoryMovements.id, {
      onDelete: "restrict",
    }),
    inMovementId: uuid("in_movement_id").references(() => inventoryMovements.id, {
      onDelete: "restrict",
    }),
    notes: text("notes"),
    initiatedByUserId: text("initiated_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    receivedByUserId: text("received_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    receivedAt: timestamp("received_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("inventory_transfers_company_num_idx").on(t.companyId, t.transferNumber),
    index("inventory_transfers_company_status_idx").on(t.companyId, t.status),
  ]
);

export const inventoryCounts = pgTable(
  "inventory_counts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    countNumber: text("count_number").notNull(),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => inventoryWarehouses.id, { onDelete: "restrict" }),
    countDate: date("count_date").notNull(),
    status: text("status").notNull().default("DRAFT"),
    notes: text("notes"),
    totalVarianceValue: numeric("total_variance_value", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    journalEntryId: uuid("journal_entry_id").references(() => journalEntries.id, {
      onDelete: "restrict",
    }),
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
    postedAt: timestamp("posted_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("inventory_counts_company_num_idx").on(t.companyId, t.countNumber),
    index("inventory_counts_company_status_idx").on(t.companyId, t.status),
  ]
);

export const inventoryCountLines = pgTable(
  "inventory_count_lines",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    countId: uuid("count_id")
      .notNull()
      .references(() => inventoryCounts.id, { onDelete: "cascade" }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => inventoryItems.id, { onDelete: "restrict" }),
    systemQuantity: numeric("system_quantity", { precision: 19, scale: 4 }).notNull(),
    countedQuantity: numeric("counted_quantity", { precision: 19, scale: 4 }).notNull(),
    varianceQuantity: numeric("variance_quantity", { precision: 19, scale: 4 }).notNull(),
    unitCost: numeric("unit_cost", { precision: 20, scale: 8 }).notNull().default("0.00000000"),
    varianceValue: numeric("variance_value", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    adjustmentMovementId: uuid("adjustment_movement_id").references(() => inventoryMovements.id, {
      onDelete: "restrict",
    }),
    notes: text("notes"),
  },
  (t) => [uniqueIndex("inventory_count_lines_count_item_idx").on(t.countId, t.itemId)]
);
