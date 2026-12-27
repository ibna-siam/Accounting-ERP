CREATE TABLE "credit_note_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"credit_note_id" uuid NOT NULL,
	"line_sequence" integer NOT NULL,
	"description" text NOT NULL,
	"quantity" numeric(19, 4) NOT NULL,
	"unit_price" numeric(19, 4) NOT NULL,
	"tax_rate_id" uuid,
	"tax_rate_percent" numeric(7, 4) DEFAULT '0.0000' NOT NULL,
	"income_account_id" uuid NOT NULL,
	"line_subtotal" numeric(19, 4) NOT NULL,
	"line_tax" numeric(19, 4) NOT NULL,
	"line_total" numeric(19, 4) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "credit_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"original_invoice_id" uuid NOT NULL,
	"credit_note_number" text,
	"issue_date" date NOT NULL,
	"currency_code" char(3) DEFAULT 'USD' NOT NULL,
	"tax_treatment" text DEFAULT 'EXCLUSIVE' NOT NULL,
	"reason" text NOT NULL,
	"subtotal" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"tax_total" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"total" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"journal_entry_id" uuid,
	"created_by_user_id" text NOT NULL,
	"issued_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "estimate_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"estimate_id" uuid NOT NULL,
	"line_sequence" integer NOT NULL,
	"description" text NOT NULL,
	"quantity" numeric(19, 4) NOT NULL,
	"unit" text,
	"unit_price" numeric(19, 4) NOT NULL,
	"discount_type" text DEFAULT 'NONE' NOT NULL,
	"discount_value" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"tax_rate_id" uuid,
	"tax_rate_percent" numeric(7, 4) DEFAULT '0.0000' NOT NULL,
	"income_account_id" uuid,
	"line_subtotal" numeric(19, 4) NOT NULL,
	"line_tax" numeric(19, 4) NOT NULL,
	"line_total" numeric(19, 4) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "estimates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"estimate_number" text NOT NULL,
	"reference_number" text,
	"issue_date" date NOT NULL,
	"expiry_date" date NOT NULL,
	"currency_code" char(3) DEFAULT 'USD' NOT NULL,
	"tax_treatment" text DEFAULT 'EXCLUSIVE' NOT NULL,
	"discount_type" text DEFAULT 'NONE' NOT NULL,
	"discount_value" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"subtotal" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"discount_total" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"tax_total" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"total" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"notes" text,
	"terms" text,
	"customer_snapshot" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"converted_invoice_id" uuid,
	"sent_at" timestamp with time zone,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "invoice_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"invoice_id" uuid NOT NULL,
	"line_sequence" integer NOT NULL,
	"description" text NOT NULL,
	"quantity" numeric(19, 4) NOT NULL,
	"unit" text,
	"unit_price" numeric(19, 4) NOT NULL,
	"discount_type" text DEFAULT 'NONE' NOT NULL,
	"discount_value" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"tax_rate_id" uuid,
	"tax_rate_percent" numeric(7, 4) DEFAULT '0.0000' NOT NULL,
	"income_account_id" uuid NOT NULL,
	"line_subtotal" numeric(19, 4) NOT NULL,
	"line_tax" numeric(19, 4) NOT NULL,
	"line_total" numeric(19, 4) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"estimate_id" uuid,
	"invoice_number" text,
	"reference_number" text,
	"issue_date" date NOT NULL,
	"due_date" date NOT NULL,
	"payment_terms_days" integer DEFAULT 30 NOT NULL,
	"currency_code" char(3) DEFAULT 'USD' NOT NULL,
	"exchange_rate" numeric(20, 8) DEFAULT '1.00000000' NOT NULL,
	"tax_treatment" text DEFAULT 'EXCLUSIVE' NOT NULL,
	"discount_type" text DEFAULT 'NONE' NOT NULL,
	"discount_value" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"subtotal" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"discount_total" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"tax_total" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"total" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"amount_paid" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"credit_applied" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"outstanding_balance" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"customer_snapshot" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"billing_address_snapshot" jsonb,
	"shipping_address_snapshot" jsonb,
	"notes" text,
	"terms" text,
	"journal_entry_id" uuid,
	"reversal_journal_entry_id" uuid,
	"sent_at" timestamp with time zone,
	"delivery_status" text,
	"created_by_user_id" text NOT NULL,
	"approved_by_user_id" text,
	"issued_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invoices_non_negative_total_chk" CHECK ("invoices"."total" >= 0 AND "invoices"."amount_paid" >= 0)
);
--> statement-breakpoint
CREATE TABLE "sales_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"company_id" uuid NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"bucket_name" text NOT NULL,
	"object_key" text NOT NULL,
	"file_name" text NOT NULL,
	"mime_type" text DEFAULT 'application/pdf' NOT NULL,
	"size_bytes" integer NOT NULL,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sales_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"default_sales_account_id" uuid,
	"default_ar_account_id" uuid,
	"default_tax_payable_account_id" uuid,
	"default_payment_terms_days" integer DEFAULT 30 NOT NULL,
	"invoice_prefix" text DEFAULT 'INV-' NOT NULL,
	"next_invoice_number" integer DEFAULT 1001 NOT NULL,
	"estimate_prefix" text DEFAULT 'EST-' NOT NULL,
	"next_estimate_number" integer DEFAULT 1001 NOT NULL,
	"credit_note_prefix" text DEFAULT 'CN-' NOT NULL,
	"next_credit_note_number" integer DEFAULT 1001 NOT NULL,
	"default_currency" char(3) DEFAULT 'USD' NOT NULL,
	"default_footer" text,
	"default_template" text DEFAULT 'EXECUTIVE' NOT NULL,
	"updated_by_user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sales_tax_rates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"rate_percent" numeric(7, 4) NOT NULL,
	"tax_account_id" uuid NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sales_tax_rates_range_chk" CHECK ("sales_tax_rates"."rate_percent" >= 0 AND "sales_tax_rates"."rate_percent" <= 100)
);
--> statement-breakpoint
ALTER TABLE "credit_note_lines" ADD CONSTRAINT "credit_note_lines_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_note_lines" ADD CONSTRAINT "credit_note_lines_credit_note_id_credit_notes_id_fk" FOREIGN KEY ("credit_note_id") REFERENCES "public"."credit_notes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_note_lines" ADD CONSTRAINT "credit_note_lines_tax_rate_id_sales_tax_rates_id_fk" FOREIGN KEY ("tax_rate_id") REFERENCES "public"."sales_tax_rates"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_note_lines" ADD CONSTRAINT "credit_note_lines_income_account_id_accounts_id_fk" FOREIGN KEY ("income_account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_notes" ADD CONSTRAINT "credit_notes_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_notes" ADD CONSTRAINT "credit_notes_customer_id_contacts_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."contacts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_notes" ADD CONSTRAINT "credit_notes_original_invoice_id_invoices_id_fk" FOREIGN KEY ("original_invoice_id") REFERENCES "public"."invoices"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_notes" ADD CONSTRAINT "credit_notes_journal_entry_id_journal_entries_id_fk" FOREIGN KEY ("journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_notes" ADD CONSTRAINT "credit_notes_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estimate_lines" ADD CONSTRAINT "estimate_lines_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estimate_lines" ADD CONSTRAINT "estimate_lines_estimate_id_estimates_id_fk" FOREIGN KEY ("estimate_id") REFERENCES "public"."estimates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estimate_lines" ADD CONSTRAINT "estimate_lines_tax_rate_id_sales_tax_rates_id_fk" FOREIGN KEY ("tax_rate_id") REFERENCES "public"."sales_tax_rates"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estimate_lines" ADD CONSTRAINT "estimate_lines_income_account_id_accounts_id_fk" FOREIGN KEY ("income_account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estimates" ADD CONSTRAINT "estimates_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estimates" ADD CONSTRAINT "estimates_customer_id_contacts_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."contacts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estimates" ADD CONSTRAINT "estimates_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_invoice_id_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_tax_rate_id_sales_tax_rates_id_fk" FOREIGN KEY ("tax_rate_id") REFERENCES "public"."sales_tax_rates"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_income_account_id_accounts_id_fk" FOREIGN KEY ("income_account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_customer_id_contacts_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."contacts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_estimate_id_estimates_id_fk" FOREIGN KEY ("estimate_id") REFERENCES "public"."estimates"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_journal_entry_id_journal_entries_id_fk" FOREIGN KEY ("journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_reversal_journal_entry_id_journal_entries_id_fk" FOREIGN KEY ("reversal_journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_approved_by_user_id_user_id_fk" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_documents" ADD CONSTRAINT "sales_documents_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_documents" ADD CONSTRAINT "sales_documents_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_settings" ADD CONSTRAINT "sales_settings_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_settings" ADD CONSTRAINT "sales_settings_default_sales_account_id_accounts_id_fk" FOREIGN KEY ("default_sales_account_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_settings" ADD CONSTRAINT "sales_settings_default_ar_account_id_accounts_id_fk" FOREIGN KEY ("default_ar_account_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_settings" ADD CONSTRAINT "sales_settings_default_tax_payable_account_id_accounts_id_fk" FOREIGN KEY ("default_tax_payable_account_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_settings" ADD CONSTRAINT "sales_settings_updated_by_user_id_user_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_tax_rates" ADD CONSTRAINT "sales_tax_rates_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_tax_rates" ADD CONSTRAINT "sales_tax_rates_tax_account_id_accounts_id_fk" FOREIGN KEY ("tax_account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "credit_note_lines_seq_uidx" ON "credit_note_lines" USING btree ("credit_note_id","line_sequence");--> statement-breakpoint
CREATE UNIQUE INDEX "credit_notes_company_number_uidx" ON "credit_notes" USING btree ("company_id","credit_note_number");--> statement-breakpoint
CREATE INDEX "credit_notes_company_invoice_idx" ON "credit_notes" USING btree ("company_id","original_invoice_id");--> statement-breakpoint
CREATE UNIQUE INDEX "estimate_lines_seq_uidx" ON "estimate_lines" USING btree ("estimate_id","line_sequence");--> statement-breakpoint
CREATE UNIQUE INDEX "estimates_company_number_uidx" ON "estimates" USING btree ("company_id","estimate_number");--> statement-breakpoint
CREATE INDEX "estimates_company_status_idx" ON "estimates" USING btree ("company_id","status");--> statement-breakpoint
CREATE INDEX "estimates_company_customer_idx" ON "estimates" USING btree ("company_id","customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "invoice_lines_seq_uidx" ON "invoice_lines" USING btree ("invoice_id","line_sequence");--> statement-breakpoint
CREATE INDEX "invoice_lines_invoice_idx" ON "invoice_lines" USING btree ("invoice_id");--> statement-breakpoint
CREATE UNIQUE INDEX "invoices_company_number_uidx" ON "invoices" USING btree ("company_id","invoice_number");--> statement-breakpoint
CREATE INDEX "invoices_company_status_due_idx" ON "invoices" USING btree ("company_id","status","due_date");--> statement-breakpoint
CREATE INDEX "invoices_company_customer_idx" ON "invoices" USING btree ("company_id","customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sales_documents_object_key_uidx" ON "sales_documents" USING btree ("bucket_name","object_key");--> statement-breakpoint
CREATE INDEX "sales_documents_entity_idx" ON "sales_documents" USING btree ("company_id","entity_type","entity_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sales_settings_company_uidx" ON "sales_settings" USING btree ("company_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sales_tax_rates_company_code_uidx" ON "sales_tax_rates" USING btree ("company_id","code");