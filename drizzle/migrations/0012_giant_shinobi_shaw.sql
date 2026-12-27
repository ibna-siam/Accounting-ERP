CREATE TABLE "tax_adjustments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"adjustment_number" text NOT NULL,
	"jurisdiction_id" uuid,
	"tax_period_id" uuid,
	"tax_code_id" uuid,
	"adjustment_type" text NOT NULL,
	"direction" text NOT NULL,
	"adjustment_date" date NOT NULL,
	"taxable_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"tax_amount" numeric(19, 4) NOT NULL,
	"tax_account_id" uuid NOT NULL,
	"offset_account_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"journal_entry_id" uuid,
	"idempotency_key" text NOT NULL,
	"created_by_user_id" text NOT NULL,
	"approved_by_user_id" text,
	"approved_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tax_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"jurisdiction_id" uuid,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"category" text DEFAULT 'STANDARD' NOT NULL,
	"applicability" text DEFAULT 'BOTH' NOT NULL,
	"default_treatment" text DEFAULT 'EXCLUSIVE' NOT NULL,
	"rate_percent" numeric(7, 4) DEFAULT '0.0000' NOT NULL,
	"recoverable_percent" numeric(7, 4) DEFAULT '100.0000' NOT NULL,
	"exemption_reason" text,
	"effective_from" date NOT NULL,
	"effective_to" date,
	"output_tax_account_id" uuid,
	"input_tax_account_id" uuid,
	"non_recoverable_expense_account_id" uuid,
	"linked_sales_tax_rate_id" uuid,
	"linked_purchase_tax_rate_id" uuid,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tax_jurisdictions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"country_code" text NOT NULL,
	"region_name" text,
	"authority_name" text NOT NULL,
	"registration_type" text DEFAULT 'VAT' NOT NULL,
	"tax_id_number" text,
	"registration_number" text,
	"effective_from" date NOT NULL,
	"effective_to" date,
	"reporting_frequency" text DEFAULT 'MONTHLY' NOT NULL,
	"currency_code" text DEFAULT 'USD' NOT NULL,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"output_tax_account_id" uuid,
	"input_tax_account_id" uuid,
	"withholding_payable_account_id" uuid,
	"withholding_receivable_account_id" uuid,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tax_periods" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"jurisdiction_id" uuid NOT NULL,
	"period_key" text NOT NULL,
	"frequency" text DEFAULT 'MONTHLY' NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"filing_due_date" date NOT NULL,
	"status" text DEFAULT 'OPEN' NOT NULL,
	"finalized_at" timestamp,
	"finalized_by_user_id" text,
	"reopened_reason" text,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tax_returns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"return_number" text NOT NULL,
	"jurisdiction_id" uuid NOT NULL,
	"tax_period_id" uuid NOT NULL,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"standard_rated_sales" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"zero_rated_sales" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"exempt_sales" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"out_of_scope_sales" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"output_tax_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"standard_rated_purchases" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"recoverable_input_tax" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"non_recoverable_input_tax" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"adjustments_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"net_tax_payable" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"net_tax_recoverable" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"box_breakdown" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"reviewer_notes" text,
	"prepared_by_user_id" text NOT NULL,
	"approved_by_user_id" text,
	"finalized_by_user_id" text,
	"finalized_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tax_transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"jurisdiction_id" uuid,
	"tax_code_id" uuid,
	"tax_code" text NOT NULL,
	"direction" text NOT NULL,
	"tax_category" text DEFAULT 'STANDARD' NOT NULL,
	"source_type" text NOT NULL,
	"source_id" text NOT NULL,
	"source_number" text NOT NULL,
	"transaction_date" date NOT NULL,
	"reporting_date" date NOT NULL,
	"tax_treatment" text DEFAULT 'EXCLUSIVE' NOT NULL,
	"taxable_amount" numeric(19, 4) NOT NULL,
	"tax_amount" numeric(19, 4) NOT NULL,
	"recoverable_tax_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"non_recoverable_tax_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"journal_entry_id" uuid,
	"is_reversed" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "withholding_tax_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"jurisdiction_id" uuid,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"category" text DEFAULT 'SUPPLIER_PAYMENT' NOT NULL,
	"rate_percent" numeric(7, 4) NOT NULL,
	"effective_from" date NOT NULL,
	"effective_to" date,
	"payable_account_id" uuid,
	"receivable_account_id" uuid,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "withholding_tax_transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"wht_code_id" uuid NOT NULL,
	"direction" text NOT NULL,
	"contact_id" uuid NOT NULL,
	"source_type" text NOT NULL,
	"source_id" text,
	"certificate_number" text,
	"transaction_date" date NOT NULL,
	"gross_amount" numeric(19, 4) NOT NULL,
	"withheld_amount" numeric(19, 4) NOT NULL,
	"settled_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"status" text DEFAULT 'DEDUCTED' NOT NULL,
	"journal_entry_id" uuid,
	"settlement_journal_entry_id" uuid,
	"idempotency_key" text NOT NULL,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tax_adjustments" ADD CONSTRAINT "tax_adjustments_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_adjustments" ADD CONSTRAINT "tax_adjustments_jurisdiction_id_tax_jurisdictions_id_fk" FOREIGN KEY ("jurisdiction_id") REFERENCES "public"."tax_jurisdictions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_adjustments" ADD CONSTRAINT "tax_adjustments_tax_period_id_tax_periods_id_fk" FOREIGN KEY ("tax_period_id") REFERENCES "public"."tax_periods"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_adjustments" ADD CONSTRAINT "tax_adjustments_tax_code_id_tax_codes_id_fk" FOREIGN KEY ("tax_code_id") REFERENCES "public"."tax_codes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_adjustments" ADD CONSTRAINT "tax_adjustments_tax_account_id_accounts_id_fk" FOREIGN KEY ("tax_account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_adjustments" ADD CONSTRAINT "tax_adjustments_offset_account_id_accounts_id_fk" FOREIGN KEY ("offset_account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_adjustments" ADD CONSTRAINT "tax_adjustments_journal_entry_id_journal_entries_id_fk" FOREIGN KEY ("journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_adjustments" ADD CONSTRAINT "tax_adjustments_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_adjustments" ADD CONSTRAINT "tax_adjustments_approved_by_user_id_user_id_fk" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_codes" ADD CONSTRAINT "tax_codes_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_codes" ADD CONSTRAINT "tax_codes_jurisdiction_id_tax_jurisdictions_id_fk" FOREIGN KEY ("jurisdiction_id") REFERENCES "public"."tax_jurisdictions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_codes" ADD CONSTRAINT "tax_codes_output_tax_account_id_accounts_id_fk" FOREIGN KEY ("output_tax_account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_codes" ADD CONSTRAINT "tax_codes_input_tax_account_id_accounts_id_fk" FOREIGN KEY ("input_tax_account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_codes" ADD CONSTRAINT "tax_codes_non_recoverable_expense_account_id_accounts_id_fk" FOREIGN KEY ("non_recoverable_expense_account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_codes" ADD CONSTRAINT "tax_codes_linked_sales_tax_rate_id_sales_tax_rates_id_fk" FOREIGN KEY ("linked_sales_tax_rate_id") REFERENCES "public"."sales_tax_rates"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_codes" ADD CONSTRAINT "tax_codes_linked_purchase_tax_rate_id_purchase_tax_rates_id_fk" FOREIGN KEY ("linked_purchase_tax_rate_id") REFERENCES "public"."purchase_tax_rates"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_codes" ADD CONSTRAINT "tax_codes_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_jurisdictions" ADD CONSTRAINT "tax_jurisdictions_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_jurisdictions" ADD CONSTRAINT "tax_jurisdictions_output_tax_account_id_accounts_id_fk" FOREIGN KEY ("output_tax_account_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_jurisdictions" ADD CONSTRAINT "tax_jurisdictions_input_tax_account_id_accounts_id_fk" FOREIGN KEY ("input_tax_account_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_jurisdictions" ADD CONSTRAINT "tax_jurisdictions_withholding_payable_account_id_accounts_id_fk" FOREIGN KEY ("withholding_payable_account_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_jurisdictions" ADD CONSTRAINT "tax_jurisdictions_withholding_receivable_account_id_accounts_id_fk" FOREIGN KEY ("withholding_receivable_account_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_jurisdictions" ADD CONSTRAINT "tax_jurisdictions_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_periods" ADD CONSTRAINT "tax_periods_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_periods" ADD CONSTRAINT "tax_periods_jurisdiction_id_tax_jurisdictions_id_fk" FOREIGN KEY ("jurisdiction_id") REFERENCES "public"."tax_jurisdictions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_periods" ADD CONSTRAINT "tax_periods_finalized_by_user_id_user_id_fk" FOREIGN KEY ("finalized_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_periods" ADD CONSTRAINT "tax_periods_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_returns" ADD CONSTRAINT "tax_returns_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_returns" ADD CONSTRAINT "tax_returns_jurisdiction_id_tax_jurisdictions_id_fk" FOREIGN KEY ("jurisdiction_id") REFERENCES "public"."tax_jurisdictions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_returns" ADD CONSTRAINT "tax_returns_tax_period_id_tax_periods_id_fk" FOREIGN KEY ("tax_period_id") REFERENCES "public"."tax_periods"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_returns" ADD CONSTRAINT "tax_returns_prepared_by_user_id_user_id_fk" FOREIGN KEY ("prepared_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_returns" ADD CONSTRAINT "tax_returns_approved_by_user_id_user_id_fk" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_returns" ADD CONSTRAINT "tax_returns_finalized_by_user_id_user_id_fk" FOREIGN KEY ("finalized_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_transactions" ADD CONSTRAINT "tax_transactions_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_transactions" ADD CONSTRAINT "tax_transactions_jurisdiction_id_tax_jurisdictions_id_fk" FOREIGN KEY ("jurisdiction_id") REFERENCES "public"."tax_jurisdictions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_transactions" ADD CONSTRAINT "tax_transactions_tax_code_id_tax_codes_id_fk" FOREIGN KEY ("tax_code_id") REFERENCES "public"."tax_codes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_transactions" ADD CONSTRAINT "tax_transactions_journal_entry_id_journal_entries_id_fk" FOREIGN KEY ("journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "withholding_tax_codes" ADD CONSTRAINT "withholding_tax_codes_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "withholding_tax_codes" ADD CONSTRAINT "withholding_tax_codes_jurisdiction_id_tax_jurisdictions_id_fk" FOREIGN KEY ("jurisdiction_id") REFERENCES "public"."tax_jurisdictions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "withholding_tax_codes" ADD CONSTRAINT "withholding_tax_codes_payable_account_id_accounts_id_fk" FOREIGN KEY ("payable_account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "withholding_tax_codes" ADD CONSTRAINT "withholding_tax_codes_receivable_account_id_accounts_id_fk" FOREIGN KEY ("receivable_account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "withholding_tax_transactions" ADD CONSTRAINT "withholding_tax_transactions_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "withholding_tax_transactions" ADD CONSTRAINT "withholding_tax_transactions_wht_code_id_withholding_tax_codes_id_fk" FOREIGN KEY ("wht_code_id") REFERENCES "public"."withholding_tax_codes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "withholding_tax_transactions" ADD CONSTRAINT "withholding_tax_transactions_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "withholding_tax_transactions" ADD CONSTRAINT "withholding_tax_transactions_journal_entry_id_journal_entries_id_fk" FOREIGN KEY ("journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "withholding_tax_transactions" ADD CONSTRAINT "withholding_tax_transactions_settlement_journal_entry_id_journal_entries_id_fk" FOREIGN KEY ("settlement_journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "withholding_tax_transactions" ADD CONSTRAINT "withholding_tax_transactions_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "tax_adjustments_company_num_idx" ON "tax_adjustments" USING btree ("company_id","adjustment_number");--> statement-breakpoint
CREATE UNIQUE INDEX "tax_adjustments_company_idem_idx" ON "tax_adjustments" USING btree ("company_id","idempotency_key");--> statement-breakpoint
CREATE UNIQUE INDEX "tax_codes_company_code_eff_idx" ON "tax_codes" USING btree ("company_id","code","effective_from");--> statement-breakpoint
CREATE INDEX "tax_codes_company_status_idx" ON "tax_codes" USING btree ("company_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "tax_jurisdictions_company_code_idx" ON "tax_jurisdictions" USING btree ("company_id","code");--> statement-breakpoint
CREATE INDEX "tax_jurisdictions_company_status_idx" ON "tax_jurisdictions" USING btree ("company_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "tax_periods_company_jur_key_idx" ON "tax_periods" USING btree ("company_id","jurisdiction_id","period_key");--> statement-breakpoint
CREATE UNIQUE INDEX "tax_returns_company_num_idx" ON "tax_returns" USING btree ("company_id","return_number");--> statement-breakpoint
CREATE INDEX "tax_returns_company_period_idx" ON "tax_returns" USING btree ("company_id","tax_period_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tax_transactions_company_src_code_idx" ON "tax_transactions" USING btree ("company_id","source_type","source_id","tax_code");--> statement-breakpoint
CREATE INDEX "tax_transactions_company_rep_date_idx" ON "tax_transactions" USING btree ("company_id","reporting_date");--> statement-breakpoint
CREATE INDEX "tax_transactions_company_dir_idx" ON "tax_transactions" USING btree ("company_id","direction");--> statement-breakpoint
CREATE UNIQUE INDEX "withholding_tax_codes_company_code_idx" ON "withholding_tax_codes" USING btree ("company_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "wht_tx_company_idem_idx" ON "withholding_tax_transactions" USING btree ("company_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "wht_tx_company_status_idx" ON "withholding_tax_transactions" USING btree ("company_id","status");