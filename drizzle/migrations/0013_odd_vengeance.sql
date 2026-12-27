CREATE TABLE "employee_advance_settlements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"advance_id" uuid NOT NULL,
	"claim_id" uuid,
	"settlement_type" text NOT NULL,
	"settlement_date" date NOT NULL,
	"amount" numeric(19, 4) NOT NULL,
	"cash_bank_account_id" uuid,
	"journal_entry_id" uuid,
	"notes" text,
	"idempotency_key" text NOT NULL,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "employee_advances" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"advance_number" text NOT NULL,
	"employee_profile_id" uuid NOT NULL,
	"request_date" date NOT NULL,
	"expected_settlement_date" date,
	"business_purpose" text NOT NULL,
	"currency_code" text DEFAULT 'USD' NOT NULL,
	"requested_amount" numeric(19, 4) NOT NULL,
	"approved_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"disbursed_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"settled_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"returned_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"outstanding_balance" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"cash_bank_account_id" uuid,
	"disbursement_date" date,
	"payment_reference" text,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"rejection_reason" text,
	"journal_entry_id" uuid,
	"reversal_journal_entry_id" uuid,
	"approved_by_user_id" text,
	"disbursed_by_user_id" text,
	"idempotency_key" text,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "employee_expense_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"employee_number" text NOT NULL,
	"user_id" text,
	"contact_id" uuid,
	"display_name" text NOT NULL,
	"email" text,
	"job_title" text,
	"department_code" text,
	"cost_center_code" text,
	"manager_user_id" text,
	"default_currency" text DEFAULT 'USD' NOT NULL,
	"bank_name" text,
	"bank_account_number" text,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "expense_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"default_expense_account_id" uuid NOT NULL,
	"default_tax_code_id" uuid,
	"tax_treatment" text DEFAULT 'EXCLUSIVE' NOT NULL,
	"requires_receipt" boolean DEFAULT true NOT NULL,
	"requires_approval" boolean DEFAULT true NOT NULL,
	"max_claim_amount" numeric(19, 4),
	"enforce_budget_control" boolean DEFAULT true NOT NULL,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "expense_claim_approvals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"claim_id" uuid NOT NULL,
	"stage" text NOT NULL,
	"decision" text NOT NULL,
	"actor_user_id" text NOT NULL,
	"comments" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "expense_claim_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"claim_id" uuid NOT NULL,
	"line_number" integer NOT NULL,
	"expense_date" date NOT NULL,
	"category_id" uuid NOT NULL,
	"expense_account_id" uuid NOT NULL,
	"line_type" text DEFAULT 'STANDARD' NOT NULL,
	"merchant_name" text,
	"description" text NOT NULL,
	"payment_method" text DEFAULT 'PERSONAL_CARD' NOT NULL,
	"cost_center_code" text,
	"amount_before_tax" numeric(19, 4) NOT NULL,
	"tax_code_id" uuid,
	"tax_treatment" text DEFAULT 'EXCLUSIVE' NOT NULL,
	"tax_rate_percent" numeric(7, 4) DEFAULT '0.0000' NOT NULL,
	"taxable_amount" numeric(19, 4) NOT NULL,
	"tax_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"recoverable_tax_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"non_recoverable_tax_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"total_amount" numeric(19, 4) NOT NULL,
	"approved_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"rejected_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"line_status" text DEFAULT 'PENDING' NOT NULL,
	"mileage_start_location" text,
	"mileage_end_location" text,
	"mileage_distance" numeric(19, 4),
	"mileage_rate_snapshot" numeric(19, 4),
	"per_diem_start_date" date,
	"per_diem_end_date" date,
	"per_diem_days" numeric(10, 2),
	"per_diem_rate_snapshot" numeric(19, 4),
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "expense_claims" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"claim_number" text NOT NULL,
	"employee_profile_id" uuid NOT NULL,
	"policy_id" uuid,
	"department_code" text,
	"cost_center_code" text,
	"claim_date" date NOT NULL,
	"expense_period_start" date,
	"expense_period_end" date,
	"business_purpose" text NOT NULL,
	"description" text,
	"currency_code" text DEFAULT 'USD' NOT NULL,
	"claimed_total_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"approved_total_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"rejected_total_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"recoverable_tax_total" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"non_recoverable_tax_total" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"settled_via_advance_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"reimbursed_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"reimbursable_balance" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"has_duplicate_warning" boolean DEFAULT false NOT NULL,
	"policy_warnings" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"policy_exception_reason" text,
	"rejection_reason" text,
	"budget_override_reason" text,
	"journal_entry_id" uuid,
	"reversal_journal_entry_id" uuid,
	"submitted_at" timestamp,
	"manager_approved_by_user_id" text,
	"finance_approved_by_user_id" text,
	"posted_by_user_id" text,
	"posted_at" timestamp,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "expense_policies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"max_single_expense_amount" numeric(19, 4),
	"max_claim_total_amount" numeric(19, 4),
	"receipt_required_above_amount" numeric(19, 4),
	"submission_deadline_days" integer,
	"manager_approval_threshold" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"finance_approval_threshold" numeric(19, 4) DEFAULT '500.0000' NOT NULL,
	"mileage_rate_per_unit" numeric(19, 4),
	"mileage_unit" text DEFAULT 'KM' NOT NULL,
	"per_diem_daily_rate" numeric(19, 4),
	"allowed_category_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"allow_policy_exceptions" boolean DEFAULT true NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "expense_receipts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"claim_id" uuid NOT NULL,
	"claim_line_id" uuid,
	"employee_profile_id" uuid NOT NULL,
	"document_category" text DEFAULT 'RECEIPT' NOT NULL,
	"file_name" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"storage_object_key" text NOT NULL,
	"content_fingerprint" text,
	"is_duplicate_fingerprint" boolean DEFAULT false NOT NULL,
	"retention_until_date" date,
	"uploaded_by_user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "expense_reimbursement_allocations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"reimbursement_id" uuid NOT NULL,
	"claim_id" uuid NOT NULL,
	"allocated_amount" numeric(19, 4) NOT NULL,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "expense_reimbursements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"reimbursement_number" text NOT NULL,
	"employee_profile_id" uuid NOT NULL,
	"payment_date" date NOT NULL,
	"payment_method" text DEFAULT 'BANK_TRANSFER' NOT NULL,
	"cash_bank_account_id" uuid NOT NULL,
	"currency_code" text DEFAULT 'USD' NOT NULL,
	"total_amount" numeric(19, 4) NOT NULL,
	"payment_reference" text,
	"notes" text,
	"status" text DEFAULT 'POSTED' NOT NULL,
	"journal_entry_id" uuid,
	"reversal_journal_entry_id" uuid,
	"reversal_reason" text,
	"idempotency_key" text NOT NULL,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "expense_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"claim_prefix" text DEFAULT 'EXP-' NOT NULL,
	"next_claim_number" integer DEFAULT 1 NOT NULL,
	"advance_prefix" text DEFAULT 'ADV-' NOT NULL,
	"next_advance_number" integer DEFAULT 1 NOT NULL,
	"reimbursement_prefix" text DEFAULT 'RMB-' NOT NULL,
	"next_reimbursement_number" integer DEFAULT 1 NOT NULL,
	"default_reimbursement_liability_account_id" uuid,
	"default_employee_advance_account_id" uuid,
	"require_manager_review" boolean DEFAULT true NOT NULL,
	"require_finance_review" boolean DEFAULT true NOT NULL,
	"finance_review_threshold" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"receipt_retention_years" integer DEFAULT 7 NOT NULL,
	"allow_self_approval" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "employee_advance_settlements" ADD CONSTRAINT "employee_advance_settlements_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_advance_settlements" ADD CONSTRAINT "employee_advance_settlements_advance_id_employee_advances_id_fk" FOREIGN KEY ("advance_id") REFERENCES "public"."employee_advances"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_advance_settlements" ADD CONSTRAINT "employee_advance_settlements_claim_id_expense_claims_id_fk" FOREIGN KEY ("claim_id") REFERENCES "public"."expense_claims"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_advance_settlements" ADD CONSTRAINT "employee_advance_settlements_cash_bank_account_id_accounts_id_fk" FOREIGN KEY ("cash_bank_account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_advance_settlements" ADD CONSTRAINT "employee_advance_settlements_journal_entry_id_journal_entries_id_fk" FOREIGN KEY ("journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_advance_settlements" ADD CONSTRAINT "employee_advance_settlements_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_advances" ADD CONSTRAINT "employee_advances_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_advances" ADD CONSTRAINT "employee_advances_employee_profile_id_employee_expense_profiles_id_fk" FOREIGN KEY ("employee_profile_id") REFERENCES "public"."employee_expense_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_advances" ADD CONSTRAINT "employee_advances_cash_bank_account_id_accounts_id_fk" FOREIGN KEY ("cash_bank_account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_advances" ADD CONSTRAINT "employee_advances_journal_entry_id_journal_entries_id_fk" FOREIGN KEY ("journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_advances" ADD CONSTRAINT "employee_advances_reversal_journal_entry_id_journal_entries_id_fk" FOREIGN KEY ("reversal_journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_advances" ADD CONSTRAINT "employee_advances_approved_by_user_id_user_id_fk" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_advances" ADD CONSTRAINT "employee_advances_disbursed_by_user_id_user_id_fk" FOREIGN KEY ("disbursed_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_advances" ADD CONSTRAINT "employee_advances_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_expense_profiles" ADD CONSTRAINT "employee_expense_profiles_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_expense_profiles" ADD CONSTRAINT "employee_expense_profiles_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_expense_profiles" ADD CONSTRAINT "employee_expense_profiles_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_expense_profiles" ADD CONSTRAINT "employee_expense_profiles_manager_user_id_user_id_fk" FOREIGN KEY ("manager_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_expense_profiles" ADD CONSTRAINT "employee_expense_profiles_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_categories" ADD CONSTRAINT "expense_categories_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_categories" ADD CONSTRAINT "expense_categories_default_expense_account_id_accounts_id_fk" FOREIGN KEY ("default_expense_account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_categories" ADD CONSTRAINT "expense_categories_default_tax_code_id_tax_codes_id_fk" FOREIGN KEY ("default_tax_code_id") REFERENCES "public"."tax_codes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_categories" ADD CONSTRAINT "expense_categories_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_claim_approvals" ADD CONSTRAINT "expense_claim_approvals_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_claim_approvals" ADD CONSTRAINT "expense_claim_approvals_claim_id_expense_claims_id_fk" FOREIGN KEY ("claim_id") REFERENCES "public"."expense_claims"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_claim_approvals" ADD CONSTRAINT "expense_claim_approvals_actor_user_id_user_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_claim_lines" ADD CONSTRAINT "expense_claim_lines_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_claim_lines" ADD CONSTRAINT "expense_claim_lines_claim_id_expense_claims_id_fk" FOREIGN KEY ("claim_id") REFERENCES "public"."expense_claims"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_claim_lines" ADD CONSTRAINT "expense_claim_lines_category_id_expense_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."expense_categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_claim_lines" ADD CONSTRAINT "expense_claim_lines_expense_account_id_accounts_id_fk" FOREIGN KEY ("expense_account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_claim_lines" ADD CONSTRAINT "expense_claim_lines_tax_code_id_tax_codes_id_fk" FOREIGN KEY ("tax_code_id") REFERENCES "public"."tax_codes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_claims" ADD CONSTRAINT "expense_claims_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_claims" ADD CONSTRAINT "expense_claims_employee_profile_id_employee_expense_profiles_id_fk" FOREIGN KEY ("employee_profile_id") REFERENCES "public"."employee_expense_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_claims" ADD CONSTRAINT "expense_claims_policy_id_expense_policies_id_fk" FOREIGN KEY ("policy_id") REFERENCES "public"."expense_policies"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_claims" ADD CONSTRAINT "expense_claims_journal_entry_id_journal_entries_id_fk" FOREIGN KEY ("journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_claims" ADD CONSTRAINT "expense_claims_reversal_journal_entry_id_journal_entries_id_fk" FOREIGN KEY ("reversal_journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_claims" ADD CONSTRAINT "expense_claims_manager_approved_by_user_id_user_id_fk" FOREIGN KEY ("manager_approved_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_claims" ADD CONSTRAINT "expense_claims_finance_approved_by_user_id_user_id_fk" FOREIGN KEY ("finance_approved_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_claims" ADD CONSTRAINT "expense_claims_posted_by_user_id_user_id_fk" FOREIGN KEY ("posted_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_claims" ADD CONSTRAINT "expense_claims_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_policies" ADD CONSTRAINT "expense_policies_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_policies" ADD CONSTRAINT "expense_policies_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_receipts" ADD CONSTRAINT "expense_receipts_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_receipts" ADD CONSTRAINT "expense_receipts_claim_id_expense_claims_id_fk" FOREIGN KEY ("claim_id") REFERENCES "public"."expense_claims"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_receipts" ADD CONSTRAINT "expense_receipts_claim_line_id_expense_claim_lines_id_fk" FOREIGN KEY ("claim_line_id") REFERENCES "public"."expense_claim_lines"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_receipts" ADD CONSTRAINT "expense_receipts_employee_profile_id_employee_expense_profiles_id_fk" FOREIGN KEY ("employee_profile_id") REFERENCES "public"."employee_expense_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_receipts" ADD CONSTRAINT "expense_receipts_uploaded_by_user_id_user_id_fk" FOREIGN KEY ("uploaded_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_reimbursement_allocations" ADD CONSTRAINT "expense_reimbursement_allocations_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_reimbursement_allocations" ADD CONSTRAINT "expense_reimbursement_allocations_reimbursement_id_expense_reimbursements_id_fk" FOREIGN KEY ("reimbursement_id") REFERENCES "public"."expense_reimbursements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_reimbursement_allocations" ADD CONSTRAINT "expense_reimbursement_allocations_claim_id_expense_claims_id_fk" FOREIGN KEY ("claim_id") REFERENCES "public"."expense_claims"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_reimbursements" ADD CONSTRAINT "expense_reimbursements_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_reimbursements" ADD CONSTRAINT "expense_reimbursements_employee_profile_id_employee_expense_profiles_id_fk" FOREIGN KEY ("employee_profile_id") REFERENCES "public"."employee_expense_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_reimbursements" ADD CONSTRAINT "expense_reimbursements_cash_bank_account_id_accounts_id_fk" FOREIGN KEY ("cash_bank_account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_reimbursements" ADD CONSTRAINT "expense_reimbursements_journal_entry_id_journal_entries_id_fk" FOREIGN KEY ("journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_reimbursements" ADD CONSTRAINT "expense_reimbursements_reversal_journal_entry_id_journal_entries_id_fk" FOREIGN KEY ("reversal_journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_reimbursements" ADD CONSTRAINT "expense_reimbursements_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_settings" ADD CONSTRAINT "expense_settings_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_settings" ADD CONSTRAINT "expense_settings_default_reimbursement_liability_account_id_accounts_id_fk" FOREIGN KEY ("default_reimbursement_liability_account_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_settings" ADD CONSTRAINT "expense_settings_default_employee_advance_account_id_accounts_id_fk" FOREIGN KEY ("default_employee_advance_account_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "employee_adv_settlements_company_idem_uidx" ON "employee_advance_settlements" USING btree ("company_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "employee_adv_settlements_adv_idx" ON "employee_advance_settlements" USING btree ("advance_id");--> statement-breakpoint
CREATE UNIQUE INDEX "employee_advances_company_num_uidx" ON "employee_advances" USING btree ("company_id","advance_number");--> statement-breakpoint
CREATE UNIQUE INDEX "employee_advances_company_idem_uidx" ON "employee_advances" USING btree ("company_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "employee_advances_company_emp_idx" ON "employee_advances" USING btree ("company_id","employee_profile_id");--> statement-breakpoint
CREATE INDEX "employee_advances_company_status_idx" ON "employee_advances" USING btree ("company_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "employee_expense_profiles_company_empnum_uidx" ON "employee_expense_profiles" USING btree ("company_id","employee_number");--> statement-breakpoint
CREATE INDEX "employee_expense_profiles_company_user_idx" ON "employee_expense_profiles" USING btree ("company_id","user_id");--> statement-breakpoint
CREATE INDEX "employee_expense_profiles_company_status_idx" ON "employee_expense_profiles" USING btree ("company_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "expense_categories_company_code_uidx" ON "expense_categories" USING btree ("company_id","code");--> statement-breakpoint
CREATE INDEX "expense_categories_company_status_idx" ON "expense_categories" USING btree ("company_id","status");--> statement-breakpoint
CREATE INDEX "expense_claim_approvals_claim_idx" ON "expense_claim_approvals" USING btree ("claim_id");--> statement-breakpoint
CREATE INDEX "expense_claim_lines_claim_idx" ON "expense_claim_lines" USING btree ("claim_id");--> statement-breakpoint
CREATE UNIQUE INDEX "expense_claims_company_num_uidx" ON "expense_claims" USING btree ("company_id","claim_number");--> statement-breakpoint
CREATE INDEX "expense_claims_company_emp_idx" ON "expense_claims" USING btree ("company_id","employee_profile_id");--> statement-breakpoint
CREATE INDEX "expense_claims_company_status_idx" ON "expense_claims" USING btree ("company_id","status");--> statement-breakpoint
CREATE INDEX "expense_claims_company_date_idx" ON "expense_claims" USING btree ("company_id","claim_date");--> statement-breakpoint
CREATE UNIQUE INDEX "expense_policies_company_code_uidx" ON "expense_policies" USING btree ("company_id","code");--> statement-breakpoint
CREATE INDEX "expense_receipts_claim_idx" ON "expense_receipts" USING btree ("claim_id");--> statement-breakpoint
CREATE INDEX "expense_receipts_company_fp_idx" ON "expense_receipts" USING btree ("company_id","content_fingerprint");--> statement-breakpoint
CREATE INDEX "expense_reimb_alloc_reimb_idx" ON "expense_reimbursement_allocations" USING btree ("reimbursement_id");--> statement-breakpoint
CREATE INDEX "expense_reimb_alloc_claim_idx" ON "expense_reimbursement_allocations" USING btree ("claim_id");--> statement-breakpoint
CREATE UNIQUE INDEX "expense_reimbursements_company_num_uidx" ON "expense_reimbursements" USING btree ("company_id","reimbursement_number");--> statement-breakpoint
CREATE UNIQUE INDEX "expense_reimbursements_company_idem_uidx" ON "expense_reimbursements" USING btree ("company_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "expense_reimbursements_company_emp_idx" ON "expense_reimbursements" USING btree ("company_id","employee_profile_id");--> statement-breakpoint
CREATE UNIQUE INDEX "expense_settings_company_uidx" ON "expense_settings" USING btree ("company_id");