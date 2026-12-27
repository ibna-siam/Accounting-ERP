CREATE TABLE "purchase_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"company_id" uuid NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"bucket_name" text NOT NULL,
	"object_key" text NOT NULL,
	"file_name" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "purchase_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"default_ap_account_id" uuid,
	"default_expense_account_id" uuid,
	"default_input_tax_account_id" uuid,
	"default_payment_terms_days" integer DEFAULT 30 NOT NULL,
	"bill_prefix" text DEFAULT 'BILL-' NOT NULL,
	"next_bill_number" integer DEFAULT 1 NOT NULL,
	"supplier_credit_note_prefix" text DEFAULT 'SCN-' NOT NULL,
	"next_supplier_credit_note_number" integer DEFAULT 1 NOT NULL,
	"payment_prefix" text DEFAULT 'PAY-' NOT NULL,
	"next_payment_number" integer DEFAULT 1 NOT NULL,
	"receipt_prefix" text DEFAULT 'RCPT-' NOT NULL,
	"next_receipt_number" integer DEFAULT 1 NOT NULL,
	"default_currency" text DEFAULT 'USD' NOT NULL,
	"default_tax_treatment" text DEFAULT 'EXCLUSIVE' NOT NULL,
	"default_footer" text,
	"updated_by_user_id" text,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "purchase_tax_rates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"rate_percent" numeric(7, 4) NOT NULL,
	"tax_account_id" uuid NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "supplier_bill_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"bill_id" uuid NOT NULL,
	"line_sequence" integer NOT NULL,
	"description" text NOT NULL,
	"quantity" numeric(19, 4) NOT NULL,
	"unit" text,
	"unit_price" numeric(19, 4) NOT NULL,
	"discount_type" text DEFAULT 'NONE' NOT NULL,
	"discount_value" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"tax_rate_id" uuid,
	"tax_rate_percent" numeric(7, 4) DEFAULT '0.0000' NOT NULL,
	"expense_account_id" uuid NOT NULL,
	"line_subtotal" numeric(19, 4) NOT NULL,
	"line_tax" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"line_total" numeric(19, 4) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "supplier_bills" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"supplier_id" uuid NOT NULL,
	"bill_number" text,
	"supplier_invoice_number" text,
	"internal_reference" text,
	"issue_date" date NOT NULL,
	"due_date" date NOT NULL,
	"payment_terms_days" integer DEFAULT 30 NOT NULL,
	"currency_code" text DEFAULT 'USD' NOT NULL,
	"exchange_rate" numeric(20, 8) DEFAULT '1.00000000' NOT NULL,
	"tax_treatment" text DEFAULT 'EXCLUSIVE' NOT NULL,
	"discount_type" text DEFAULT 'NONE' NOT NULL,
	"discount_value" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"subtotal" numeric(19, 4) NOT NULL,
	"discount_total" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"tax_total" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"total" numeric(19, 4) NOT NULL,
	"amount_paid" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"credit_applied" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"outstanding_balance" numeric(19, 4) NOT NULL,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"journal_entry_id" uuid,
	"reversal_journal_entry_id" uuid,
	"supplier_snapshot" jsonb,
	"billing_address_snapshot" jsonb,
	"notes" text,
	"terms" text,
	"created_by_user_id" text NOT NULL,
	"approved_by_user_id" text,
	"issued_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "supplier_credit_note_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"credit_note_id" uuid NOT NULL,
	"line_sequence" integer NOT NULL,
	"description" text NOT NULL,
	"quantity" numeric(19, 4) NOT NULL,
	"unit_price" numeric(19, 4) NOT NULL,
	"tax_rate_id" uuid,
	"tax_rate_percent" numeric(7, 4) DEFAULT '0.0000' NOT NULL,
	"expense_account_id" uuid NOT NULL,
	"line_subtotal" numeric(19, 4) NOT NULL,
	"line_tax" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"line_total" numeric(19, 4) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "supplier_credit_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"supplier_id" uuid NOT NULL,
	"original_bill_id" uuid,
	"credit_note_number" text,
	"supplier_reference" text,
	"issue_date" date NOT NULL,
	"currency_code" text DEFAULT 'USD' NOT NULL,
	"tax_treatment" text DEFAULT 'EXCLUSIVE' NOT NULL,
	"reason" text NOT NULL,
	"subtotal" numeric(19, 4) NOT NULL,
	"tax_total" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"total" numeric(19, 4) NOT NULL,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"journal_entry_id" uuid,
	"created_by_user_id" text NOT NULL,
	"issued_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payment_allocations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"payment_id" uuid NOT NULL,
	"target_type" text NOT NULL,
	"invoice_id" uuid,
	"supplier_bill_id" uuid,
	"allocated_amount" numeric(19, 4) NOT NULL,
	"allocation_date" date NOT NULL,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"reversed_at" timestamp,
	"reversed_by_user_id" text,
	"reversal_reason" text,
	"idempotency_key" text,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"direction" text NOT NULL,
	"contact_id" uuid NOT NULL,
	"payment_number" text NOT NULL,
	"payment_date" date NOT NULL,
	"payment_method" text DEFAULT 'BANK_TRANSFER' NOT NULL,
	"cash_bank_account_id" uuid NOT NULL,
	"currency_code" text DEFAULT 'USD' NOT NULL,
	"exchange_rate" numeric(20, 8) DEFAULT '1.00000000' NOT NULL,
	"amount" numeric(19, 4) NOT NULL,
	"allocated_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"unallocated_amount" numeric(19, 4) NOT NULL,
	"reference_number" text,
	"external_reference" text,
	"notes" text,
	"status" text DEFAULT 'POSTED' NOT NULL,
	"journal_entry_id" uuid,
	"reversal_journal_entry_id" uuid,
	"idempotency_key" text,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "purchase_documents" ADD CONSTRAINT "purchase_documents_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_documents" ADD CONSTRAINT "purchase_documents_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_documents" ADD CONSTRAINT "purchase_documents_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_settings" ADD CONSTRAINT "purchase_settings_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_settings" ADD CONSTRAINT "purchase_settings_default_ap_account_id_accounts_id_fk" FOREIGN KEY ("default_ap_account_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_settings" ADD CONSTRAINT "purchase_settings_default_expense_account_id_accounts_id_fk" FOREIGN KEY ("default_expense_account_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_settings" ADD CONSTRAINT "purchase_settings_default_input_tax_account_id_accounts_id_fk" FOREIGN KEY ("default_input_tax_account_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_settings" ADD CONSTRAINT "purchase_settings_updated_by_user_id_user_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_tax_rates" ADD CONSTRAINT "purchase_tax_rates_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_tax_rates" ADD CONSTRAINT "purchase_tax_rates_tax_account_id_accounts_id_fk" FOREIGN KEY ("tax_account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_bill_lines" ADD CONSTRAINT "supplier_bill_lines_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_bill_lines" ADD CONSTRAINT "supplier_bill_lines_bill_id_supplier_bills_id_fk" FOREIGN KEY ("bill_id") REFERENCES "public"."supplier_bills"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_bill_lines" ADD CONSTRAINT "supplier_bill_lines_tax_rate_id_purchase_tax_rates_id_fk" FOREIGN KEY ("tax_rate_id") REFERENCES "public"."purchase_tax_rates"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_bill_lines" ADD CONSTRAINT "supplier_bill_lines_expense_account_id_accounts_id_fk" FOREIGN KEY ("expense_account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_bills" ADD CONSTRAINT "supplier_bills_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_bills" ADD CONSTRAINT "supplier_bills_supplier_id_contacts_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."contacts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_bills" ADD CONSTRAINT "supplier_bills_journal_entry_id_journal_entries_id_fk" FOREIGN KEY ("journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_bills" ADD CONSTRAINT "supplier_bills_reversal_journal_entry_id_journal_entries_id_fk" FOREIGN KEY ("reversal_journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_bills" ADD CONSTRAINT "supplier_bills_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_bills" ADD CONSTRAINT "supplier_bills_approved_by_user_id_user_id_fk" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_credit_note_lines" ADD CONSTRAINT "supplier_credit_note_lines_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_credit_note_lines" ADD CONSTRAINT "supplier_credit_note_lines_credit_note_id_supplier_credit_notes_id_fk" FOREIGN KEY ("credit_note_id") REFERENCES "public"."supplier_credit_notes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_credit_note_lines" ADD CONSTRAINT "supplier_credit_note_lines_tax_rate_id_purchase_tax_rates_id_fk" FOREIGN KEY ("tax_rate_id") REFERENCES "public"."purchase_tax_rates"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_credit_note_lines" ADD CONSTRAINT "supplier_credit_note_lines_expense_account_id_accounts_id_fk" FOREIGN KEY ("expense_account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_credit_notes" ADD CONSTRAINT "supplier_credit_notes_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_credit_notes" ADD CONSTRAINT "supplier_credit_notes_supplier_id_contacts_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."contacts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_credit_notes" ADD CONSTRAINT "supplier_credit_notes_original_bill_id_supplier_bills_id_fk" FOREIGN KEY ("original_bill_id") REFERENCES "public"."supplier_bills"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_credit_notes" ADD CONSTRAINT "supplier_credit_notes_journal_entry_id_journal_entries_id_fk" FOREIGN KEY ("journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_credit_notes" ADD CONSTRAINT "supplier_credit_notes_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_payment_id_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_invoice_id_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoices"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_supplier_bill_id_supplier_bills_id_fk" FOREIGN KEY ("supplier_bill_id") REFERENCES "public"."supplier_bills"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_reversed_by_user_id_user_id_fk" FOREIGN KEY ("reversed_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_cash_bank_account_id_accounts_id_fk" FOREIGN KEY ("cash_bank_account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_journal_entry_id_journal_entries_id_fk" FOREIGN KEY ("journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_reversal_journal_entry_id_journal_entries_id_fk" FOREIGN KEY ("reversal_journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "purchase_documents_object_key_idx" ON "purchase_documents" USING btree ("object_key");--> statement-breakpoint
CREATE INDEX "purchase_documents_company_entity_idx" ON "purchase_documents" USING btree ("company_id","entity_type","entity_id");--> statement-breakpoint
CREATE UNIQUE INDEX "purchase_settings_company_idx" ON "purchase_settings" USING btree ("company_id");--> statement-breakpoint
CREATE UNIQUE INDEX "purchase_tax_rates_company_code_idx" ON "purchase_tax_rates" USING btree ("company_id","code");--> statement-breakpoint
CREATE INDEX "supplier_bill_lines_bill_idx" ON "supplier_bill_lines" USING btree ("bill_id");--> statement-breakpoint
CREATE UNIQUE INDEX "supplier_bills_company_number_idx" ON "supplier_bills" USING btree ("company_id","bill_number");--> statement-breakpoint
CREATE INDEX "supplier_bills_company_status_idx" ON "supplier_bills" USING btree ("company_id","status");--> statement-breakpoint
CREATE INDEX "supplier_bills_company_supplier_idx" ON "supplier_bills" USING btree ("company_id","supplier_id");--> statement-breakpoint
CREATE INDEX "supplier_bills_company_due_date_idx" ON "supplier_bills" USING btree ("company_id","due_date");--> statement-breakpoint
CREATE INDEX "supplier_bills_company_supplier_ref_idx" ON "supplier_bills" USING btree ("company_id","supplier_id","supplier_invoice_number");--> statement-breakpoint
CREATE INDEX "supplier_credit_note_lines_cn_idx" ON "supplier_credit_note_lines" USING btree ("credit_note_id");--> statement-breakpoint
CREATE UNIQUE INDEX "supplier_credit_notes_company_number_idx" ON "supplier_credit_notes" USING btree ("company_id","credit_note_number");--> statement-breakpoint
CREATE INDEX "supplier_credit_notes_company_bill_idx" ON "supplier_credit_notes" USING btree ("company_id","original_bill_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_allocations_company_idempotency_idx" ON "payment_allocations" USING btree ("company_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "payment_allocations_payment_idx" ON "payment_allocations" USING btree ("payment_id");--> statement-breakpoint
CREATE INDEX "payment_allocations_invoice_idx" ON "payment_allocations" USING btree ("invoice_id");--> statement-breakpoint
CREATE INDEX "payment_allocations_bill_idx" ON "payment_allocations" USING btree ("supplier_bill_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payments_company_number_idx" ON "payments" USING btree ("company_id","payment_number");--> statement-breakpoint
CREATE UNIQUE INDEX "payments_company_idempotency_idx" ON "payments" USING btree ("company_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "payments_company_direction_idx" ON "payments" USING btree ("company_id","direction");--> statement-breakpoint
CREATE INDEX "payments_company_contact_idx" ON "payments" USING btree ("company_id","contact_id");--> statement-breakpoint
CREATE INDEX "payments_company_date_idx" ON "payments" USING btree ("company_id","payment_date");