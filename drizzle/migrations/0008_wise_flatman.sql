CREATE TABLE "inventory_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"parent_category_id" uuid,
	"default_inventory_account_id" uuid,
	"default_cogs_account_id" uuid,
	"default_sales_account_id" uuid,
	"default_purchase_account_id" uuid,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inventory_cost_layers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"warehouse_id" uuid NOT NULL,
	"receipt_movement_id" uuid NOT NULL,
	"receipt_date" date NOT NULL,
	"original_quantity" numeric(19, 4) NOT NULL,
	"remaining_quantity" numeric(19, 4) NOT NULL,
	"unit_cost" numeric(20, 8) NOT NULL,
	"remaining_value" numeric(19, 4) NOT NULL,
	"status" text DEFAULT 'OPEN' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inventory_count_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"count_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"system_quantity" numeric(19, 4) NOT NULL,
	"counted_quantity" numeric(19, 4) NOT NULL,
	"variance_quantity" numeric(19, 4) NOT NULL,
	"unit_cost" numeric(20, 8) DEFAULT '0.00000000' NOT NULL,
	"variance_value" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"adjustment_movement_id" uuid,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "inventory_counts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"count_number" text NOT NULL,
	"warehouse_id" uuid NOT NULL,
	"count_date" date NOT NULL,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"notes" text,
	"total_variance_value" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"journal_entry_id" uuid,
	"created_by_user_id" text NOT NULL,
	"submitted_by_user_id" text,
	"approved_by_user_id" text,
	"approved_at" timestamp,
	"posted_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inventory_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"sku" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"item_type" text DEFAULT 'INVENTORY' NOT NULL,
	"valuation_method" text DEFAULT 'FIFO' NOT NULL,
	"category_id" uuid,
	"base_unit_id" uuid,
	"base_unit_code" text DEFAULT 'PCS' NOT NULL,
	"barcode" text,
	"manufacturer" text,
	"model" text,
	"purchase_description" text,
	"sales_description" text,
	"inventory_asset_account_id" uuid,
	"cogs_account_id" uuid,
	"sales_revenue_account_id" uuid,
	"purchase_expense_account_id" uuid,
	"preferred_supplier_id" uuid,
	"reorder_threshold" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"reorder_quantity" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"default_cost" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"selling_price" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inventory_movements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"warehouse_id" uuid NOT NULL,
	"movement_type" text NOT NULL,
	"transaction_date" date NOT NULL,
	"quantity_delta" numeric(19, 4) NOT NULL,
	"base_unit_code" text DEFAULT 'PCS' NOT NULL,
	"unit_cost" numeric(20, 8) DEFAULT '0.00000000' NOT NULL,
	"total_cost" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"running_quantity" numeric(19, 4) NOT NULL,
	"valuation_method" text NOT NULL,
	"source_type" text NOT NULL,
	"source_id" text,
	"source_line_id" text,
	"reference_number" text,
	"notes" text,
	"journal_entry_id" uuid,
	"related_movement_id" uuid,
	"idempotency_key" text NOT NULL,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inventory_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"inventory_enabled" boolean DEFAULT true NOT NULL,
	"default_valuation_method" text DEFAULT 'FIFO' NOT NULL,
	"default_warehouse_id" uuid,
	"allow_negative_stock" boolean DEFAULT false NOT NULL,
	"require_adjustment_approval" boolean DEFAULT true NOT NULL,
	"default_inventory_asset_account_id" uuid,
	"default_cogs_account_id" uuid,
	"default_sales_account_id" uuid,
	"default_adjustment_account_id" uuid,
	"default_opening_equity_account_id" uuid,
	"item_prefix" text DEFAULT 'ITEM-' NOT NULL,
	"next_item_number" integer DEFAULT 1 NOT NULL,
	"transfer_prefix" text DEFAULT 'TRF-' NOT NULL,
	"next_transfer_number" integer DEFAULT 1 NOT NULL,
	"count_prefix" text DEFAULT 'CNT-' NOT NULL,
	"next_count_number" integer DEFAULT 1 NOT NULL,
	"adjustment_prefix" text DEFAULT 'ADJ-' NOT NULL,
	"next_adjustment_number" integer DEFAULT 1 NOT NULL,
	"updated_by_user_id" text,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inventory_stock_balances" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"warehouse_id" uuid NOT NULL,
	"quantity_on_hand" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"quantity_reserved" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"average_unit_cost" numeric(20, 8) DEFAULT '0.00000000' NOT NULL,
	"total_value" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"last_movement_at" timestamp,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inventory_transfers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"transfer_number" text NOT NULL,
	"source_warehouse_id" uuid NOT NULL,
	"destination_warehouse_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"quantity" numeric(19, 4) NOT NULL,
	"transfer_date" date NOT NULL,
	"status" text DEFAULT 'IN_TRANSIT' NOT NULL,
	"unit_cost" numeric(20, 8) DEFAULT '0.00000000' NOT NULL,
	"total_value" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"out_movement_id" uuid,
	"in_movement_id" uuid,
	"notes" text,
	"initiated_by_user_id" text NOT NULL,
	"received_by_user_id" text,
	"received_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inventory_units" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"symbol" text NOT NULL,
	"decimal_precision" integer DEFAULT 2 NOT NULL,
	"base_unit_id" uuid,
	"conversion_factor" numeric(19, 6) DEFAULT '1.000000' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inventory_warehouses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"address" text,
	"contact_name" text,
	"contact_phone" text,
	"is_default" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "inventory_categories" ADD CONSTRAINT "inventory_categories_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_categories" ADD CONSTRAINT "inventory_categories_default_inventory_account_id_accounts_id_fk" FOREIGN KEY ("default_inventory_account_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_categories" ADD CONSTRAINT "inventory_categories_default_cogs_account_id_accounts_id_fk" FOREIGN KEY ("default_cogs_account_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_categories" ADD CONSTRAINT "inventory_categories_default_sales_account_id_accounts_id_fk" FOREIGN KEY ("default_sales_account_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_categories" ADD CONSTRAINT "inventory_categories_default_purchase_account_id_accounts_id_fk" FOREIGN KEY ("default_purchase_account_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_cost_layers" ADD CONSTRAINT "inventory_cost_layers_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_cost_layers" ADD CONSTRAINT "inventory_cost_layers_item_id_inventory_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."inventory_items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_cost_layers" ADD CONSTRAINT "inventory_cost_layers_warehouse_id_inventory_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "public"."inventory_warehouses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_cost_layers" ADD CONSTRAINT "inventory_cost_layers_receipt_movement_id_inventory_movements_id_fk" FOREIGN KEY ("receipt_movement_id") REFERENCES "public"."inventory_movements"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_count_lines" ADD CONSTRAINT "inventory_count_lines_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_count_lines" ADD CONSTRAINT "inventory_count_lines_count_id_inventory_counts_id_fk" FOREIGN KEY ("count_id") REFERENCES "public"."inventory_counts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_count_lines" ADD CONSTRAINT "inventory_count_lines_item_id_inventory_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."inventory_items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_count_lines" ADD CONSTRAINT "inventory_count_lines_adjustment_movement_id_inventory_movements_id_fk" FOREIGN KEY ("adjustment_movement_id") REFERENCES "public"."inventory_movements"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_counts" ADD CONSTRAINT "inventory_counts_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_counts" ADD CONSTRAINT "inventory_counts_warehouse_id_inventory_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "public"."inventory_warehouses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_counts" ADD CONSTRAINT "inventory_counts_journal_entry_id_journal_entries_id_fk" FOREIGN KEY ("journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_counts" ADD CONSTRAINT "inventory_counts_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_counts" ADD CONSTRAINT "inventory_counts_submitted_by_user_id_user_id_fk" FOREIGN KEY ("submitted_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_counts" ADD CONSTRAINT "inventory_counts_approved_by_user_id_user_id_fk" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_category_id_inventory_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."inventory_categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_base_unit_id_inventory_units_id_fk" FOREIGN KEY ("base_unit_id") REFERENCES "public"."inventory_units"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_inventory_asset_account_id_accounts_id_fk" FOREIGN KEY ("inventory_asset_account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_cogs_account_id_accounts_id_fk" FOREIGN KEY ("cogs_account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_sales_revenue_account_id_accounts_id_fk" FOREIGN KEY ("sales_revenue_account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_purchase_expense_account_id_accounts_id_fk" FOREIGN KEY ("purchase_expense_account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_preferred_supplier_id_contacts_id_fk" FOREIGN KEY ("preferred_supplier_id") REFERENCES "public"."contacts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_item_id_inventory_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."inventory_items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_warehouse_id_inventory_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "public"."inventory_warehouses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_journal_entry_id_journal_entries_id_fk" FOREIGN KEY ("journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_settings" ADD CONSTRAINT "inventory_settings_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_settings" ADD CONSTRAINT "inventory_settings_default_warehouse_id_inventory_warehouses_id_fk" FOREIGN KEY ("default_warehouse_id") REFERENCES "public"."inventory_warehouses"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_settings" ADD CONSTRAINT "inventory_settings_default_inventory_asset_account_id_accounts_id_fk" FOREIGN KEY ("default_inventory_asset_account_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_settings" ADD CONSTRAINT "inventory_settings_default_cogs_account_id_accounts_id_fk" FOREIGN KEY ("default_cogs_account_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_settings" ADD CONSTRAINT "inventory_settings_default_sales_account_id_accounts_id_fk" FOREIGN KEY ("default_sales_account_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_settings" ADD CONSTRAINT "inventory_settings_default_adjustment_account_id_accounts_id_fk" FOREIGN KEY ("default_adjustment_account_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_settings" ADD CONSTRAINT "inventory_settings_default_opening_equity_account_id_accounts_id_fk" FOREIGN KEY ("default_opening_equity_account_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_settings" ADD CONSTRAINT "inventory_settings_updated_by_user_id_user_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_stock_balances" ADD CONSTRAINT "inventory_stock_balances_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_stock_balances" ADD CONSTRAINT "inventory_stock_balances_item_id_inventory_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."inventory_items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_stock_balances" ADD CONSTRAINT "inventory_stock_balances_warehouse_id_inventory_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "public"."inventory_warehouses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_transfers" ADD CONSTRAINT "inventory_transfers_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_transfers" ADD CONSTRAINT "inventory_transfers_source_warehouse_id_inventory_warehouses_id_fk" FOREIGN KEY ("source_warehouse_id") REFERENCES "public"."inventory_warehouses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_transfers" ADD CONSTRAINT "inventory_transfers_destination_warehouse_id_inventory_warehouses_id_fk" FOREIGN KEY ("destination_warehouse_id") REFERENCES "public"."inventory_warehouses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_transfers" ADD CONSTRAINT "inventory_transfers_item_id_inventory_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."inventory_items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_transfers" ADD CONSTRAINT "inventory_transfers_out_movement_id_inventory_movements_id_fk" FOREIGN KEY ("out_movement_id") REFERENCES "public"."inventory_movements"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_transfers" ADD CONSTRAINT "inventory_transfers_in_movement_id_inventory_movements_id_fk" FOREIGN KEY ("in_movement_id") REFERENCES "public"."inventory_movements"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_transfers" ADD CONSTRAINT "inventory_transfers_initiated_by_user_id_user_id_fk" FOREIGN KEY ("initiated_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_transfers" ADD CONSTRAINT "inventory_transfers_received_by_user_id_user_id_fk" FOREIGN KEY ("received_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_units" ADD CONSTRAINT "inventory_units_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_warehouses" ADD CONSTRAINT "inventory_warehouses_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_warehouses" ADD CONSTRAINT "inventory_warehouses_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_categories_company_code_idx" ON "inventory_categories" USING btree ("company_id","code");--> statement-breakpoint
CREATE INDEX "inventory_cost_layers_fifo_lookup_idx" ON "inventory_cost_layers" USING btree ("company_id","item_id","warehouse_id","status","receipt_date","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_count_lines_count_item_idx" ON "inventory_count_lines" USING btree ("count_id","item_id");--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_counts_company_num_idx" ON "inventory_counts" USING btree ("company_id","count_number");--> statement-breakpoint
CREATE INDEX "inventory_counts_company_status_idx" ON "inventory_counts" USING btree ("company_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_items_company_sku_idx" ON "inventory_items" USING btree ("company_id","sku");--> statement-breakpoint
CREATE INDEX "inventory_items_company_type_active_idx" ON "inventory_items" USING btree ("company_id","item_type","is_active");--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_movements_company_idem_idx" ON "inventory_movements" USING btree ("company_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "inventory_movements_company_item_date_idx" ON "inventory_movements" USING btree ("company_id","item_id","transaction_date");--> statement-breakpoint
CREATE INDEX "inventory_movements_company_source_idx" ON "inventory_movements" USING btree ("company_id","source_type","source_id");--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_settings_company_idx" ON "inventory_settings" USING btree ("company_id");--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_stock_balances_company_item_wh_idx" ON "inventory_stock_balances" USING btree ("company_id","item_id","warehouse_id");--> statement-breakpoint
CREATE INDEX "inventory_stock_balances_company_wh_idx" ON "inventory_stock_balances" USING btree ("company_id","warehouse_id");--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_transfers_company_num_idx" ON "inventory_transfers" USING btree ("company_id","transfer_number");--> statement-breakpoint
CREATE INDEX "inventory_transfers_company_status_idx" ON "inventory_transfers" USING btree ("company_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_units_company_code_idx" ON "inventory_units" USING btree ("company_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_warehouses_company_code_idx" ON "inventory_warehouses" USING btree ("company_id","code");--> statement-breakpoint
CREATE INDEX "inventory_warehouses_company_active_idx" ON "inventory_warehouses" USING btree ("company_id","is_active");