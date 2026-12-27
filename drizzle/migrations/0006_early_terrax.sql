CREATE TABLE "asset_adjustments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"asset_id" uuid NOT NULL,
	"effective_date" date NOT NULL,
	"reason" text NOT NULL,
	"previous_config" jsonb NOT NULL,
	"new_config" jsonb NOT NULL,
	"adjusted_by_user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "asset_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"asset_account_id" uuid NOT NULL,
	"accumulated_depreciation_account_id" uuid NOT NULL,
	"depreciation_expense_account_id" uuid NOT NULL,
	"disposal_gain_account_id" uuid NOT NULL,
	"disposal_loss_account_id" uuid NOT NULL,
	"default_depreciation_method" text DEFAULT 'STRAIGHT_LINE' NOT NULL,
	"default_useful_life_months" integer DEFAULT 60 NOT NULL,
	"default_declining_rate_percent" numeric(7, 4),
	"default_residual_percent" numeric(7, 4) DEFAULT '0.0000' NOT NULL,
	"capitalization_threshold" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "asset_transfers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"asset_id" uuid NOT NULL,
	"from_location" text,
	"to_location" text,
	"from_department" text,
	"to_department" text,
	"effective_date" date NOT NULL,
	"reason" text NOT NULL,
	"transferred_by_user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "depreciation_run_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"asset_id" uuid NOT NULL,
	"period_key" text NOT NULL,
	"opening_carrying_amount" numeric(19, 4) NOT NULL,
	"depreciation_amount" numeric(19, 4) NOT NULL,
	"closing_accumulated_depreciation" numeric(19, 4) NOT NULL,
	"closing_carrying_amount" numeric(19, 4) NOT NULL,
	"status" text DEFAULT 'POSTED' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "depreciation_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"period_key" text NOT NULL,
	"period_start_date" date NOT NULL,
	"period_end_date" date NOT NULL,
	"run_date" date NOT NULL,
	"asset_count" integer DEFAULT 0 NOT NULL,
	"total_depreciation" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"status" text DEFAULT 'POSTED' NOT NULL,
	"journal_entry_id" uuid,
	"reversal_journal_entry_id" uuid,
	"idempotency_key" text,
	"created_by_user_id" text NOT NULL,
	"posted_by_user_id" text,
	"posted_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fixed_asset_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"asset_prefix" text DEFAULT 'FA-' NOT NULL,
	"next_asset_number" integer DEFAULT 1 NOT NULL,
	"proration_policy" text DEFAULT 'FULL_MONTH' NOT NULL,
	"updated_by_user_id" text,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fixed_assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"asset_code" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"acquisition_date" date NOT NULL,
	"capitalization_date" date,
	"in_service_date" date,
	"depreciation_start_date" date NOT NULL,
	"currency_code" text DEFAULT 'USD' NOT NULL,
	"acquisition_cost" numeric(19, 4) NOT NULL,
	"capitalized_cost" numeric(19, 4) NOT NULL,
	"residual_value" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"accumulated_depreciation" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"net_book_value" numeric(19, 4) NOT NULL,
	"useful_life_months" integer NOT NULL,
	"depreciation_method" text DEFAULT 'STRAIGHT_LINE' NOT NULL,
	"declining_rate_percent" numeric(7, 4),
	"proration_policy" text DEFAULT 'FULL_MONTH' NOT NULL,
	"location" text,
	"department" text,
	"serial_number" text,
	"manufacturer" text,
	"model" text,
	"supplier_id" uuid,
	"source_bill_id" uuid,
	"source_bill_line_id" uuid,
	"acquisition_journal_entry_id" uuid,
	"disposal_date" date,
	"disposal_type" text,
	"disposal_reason" text,
	"disposal_proceeds" numeric(19, 4),
	"disposal_gain_loss" numeric(19, 4),
	"disposal_journal_entry_id" uuid,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"notes" text,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "asset_adjustments" ADD CONSTRAINT "asset_adjustments_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_adjustments" ADD CONSTRAINT "asset_adjustments_asset_id_fixed_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."fixed_assets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_adjustments" ADD CONSTRAINT "asset_adjustments_adjusted_by_user_id_user_id_fk" FOREIGN KEY ("adjusted_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_categories" ADD CONSTRAINT "asset_categories_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_categories" ADD CONSTRAINT "asset_categories_asset_account_id_accounts_id_fk" FOREIGN KEY ("asset_account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_categories" ADD CONSTRAINT "asset_categories_accumulated_depreciation_account_id_accounts_id_fk" FOREIGN KEY ("accumulated_depreciation_account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_categories" ADD CONSTRAINT "asset_categories_depreciation_expense_account_id_accounts_id_fk" FOREIGN KEY ("depreciation_expense_account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_categories" ADD CONSTRAINT "asset_categories_disposal_gain_account_id_accounts_id_fk" FOREIGN KEY ("disposal_gain_account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_categories" ADD CONSTRAINT "asset_categories_disposal_loss_account_id_accounts_id_fk" FOREIGN KEY ("disposal_loss_account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_categories" ADD CONSTRAINT "asset_categories_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_transfers" ADD CONSTRAINT "asset_transfers_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_transfers" ADD CONSTRAINT "asset_transfers_asset_id_fixed_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."fixed_assets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_transfers" ADD CONSTRAINT "asset_transfers_transferred_by_user_id_user_id_fk" FOREIGN KEY ("transferred_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "depreciation_run_items" ADD CONSTRAINT "depreciation_run_items_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "depreciation_run_items" ADD CONSTRAINT "depreciation_run_items_run_id_depreciation_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."depreciation_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "depreciation_run_items" ADD CONSTRAINT "depreciation_run_items_asset_id_fixed_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."fixed_assets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "depreciation_runs" ADD CONSTRAINT "depreciation_runs_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "depreciation_runs" ADD CONSTRAINT "depreciation_runs_journal_entry_id_journal_entries_id_fk" FOREIGN KEY ("journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "depreciation_runs" ADD CONSTRAINT "depreciation_runs_reversal_journal_entry_id_journal_entries_id_fk" FOREIGN KEY ("reversal_journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "depreciation_runs" ADD CONSTRAINT "depreciation_runs_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "depreciation_runs" ADD CONSTRAINT "depreciation_runs_posted_by_user_id_user_id_fk" FOREIGN KEY ("posted_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fixed_asset_settings" ADD CONSTRAINT "fixed_asset_settings_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fixed_asset_settings" ADD CONSTRAINT "fixed_asset_settings_updated_by_user_id_user_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fixed_assets" ADD CONSTRAINT "fixed_assets_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fixed_assets" ADD CONSTRAINT "fixed_assets_category_id_asset_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."asset_categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fixed_assets" ADD CONSTRAINT "fixed_assets_supplier_id_contacts_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."contacts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fixed_assets" ADD CONSTRAINT "fixed_assets_source_bill_id_supplier_bills_id_fk" FOREIGN KEY ("source_bill_id") REFERENCES "public"."supplier_bills"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fixed_assets" ADD CONSTRAINT "fixed_assets_source_bill_line_id_supplier_bill_lines_id_fk" FOREIGN KEY ("source_bill_line_id") REFERENCES "public"."supplier_bill_lines"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fixed_assets" ADD CONSTRAINT "fixed_assets_acquisition_journal_entry_id_journal_entries_id_fk" FOREIGN KEY ("acquisition_journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fixed_assets" ADD CONSTRAINT "fixed_assets_disposal_journal_entry_id_journal_entries_id_fk" FOREIGN KEY ("disposal_journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fixed_assets" ADD CONSTRAINT "fixed_assets_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "asset_adjustments_asset_idx" ON "asset_adjustments" USING btree ("asset_id");--> statement-breakpoint
CREATE UNIQUE INDEX "asset_categories_company_code_idx" ON "asset_categories" USING btree ("company_id","code");--> statement-breakpoint
CREATE INDEX "asset_categories_company_status_idx" ON "asset_categories" USING btree ("company_id","status");--> statement-breakpoint
CREATE INDEX "asset_transfers_asset_idx" ON "asset_transfers" USING btree ("asset_id");--> statement-breakpoint
CREATE INDEX "depreciation_run_items_run_idx" ON "depreciation_run_items" USING btree ("run_id");--> statement-breakpoint
CREATE INDEX "depreciation_run_items_asset_period_idx" ON "depreciation_run_items" USING btree ("company_id","asset_id","period_key");--> statement-breakpoint
CREATE UNIQUE INDEX "depreciation_runs_company_idempotency_idx" ON "depreciation_runs" USING btree ("company_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "depreciation_runs_company_period_idx" ON "depreciation_runs" USING btree ("company_id","period_key");--> statement-breakpoint
CREATE UNIQUE INDEX "fixed_asset_settings_company_idx" ON "fixed_asset_settings" USING btree ("company_id");--> statement-breakpoint
CREATE UNIQUE INDEX "fixed_assets_company_code_idx" ON "fixed_assets" USING btree ("company_id","asset_code");--> statement-breakpoint
CREATE UNIQUE INDEX "fixed_assets_company_bill_line_idx" ON "fixed_assets" USING btree ("company_id","source_bill_line_id");--> statement-breakpoint
CREATE INDEX "fixed_assets_company_status_idx" ON "fixed_assets" USING btree ("company_id","status");--> statement-breakpoint
CREATE INDEX "fixed_assets_company_category_idx" ON "fixed_assets" USING btree ("company_id","category_id");