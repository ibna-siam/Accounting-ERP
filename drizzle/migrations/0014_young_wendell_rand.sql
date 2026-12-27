CREATE TABLE "automation_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"name" text NOT NULL,
	"trigger_type" text NOT NULL,
	"condition_config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"action_type" text DEFAULT 'NOTIFY' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "compliance_checklists" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"period_key" text NOT NULL,
	"item_code" text NOT NULL,
	"title" text NOT NULL,
	"category" text DEFAULT 'PERIOD_CLOSE' NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"evidence_reference" text,
	"completed_by_user_id" text,
	"completed_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "consolidation_eliminations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"period_key" text NOT NULL,
	"elimination_type" text NOT NULL,
	"account_category" text NOT NULL,
	"amount" numeric(19, 4) NOT NULL,
	"description" text NOT NULL,
	"source_intercompany_id" uuid,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "consolidation_group_members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"company_id" uuid NOT NULL,
	"ownership_percent" numeric(7, 4) DEFAULT '100.0000' NOT NULL,
	"translation_method" text DEFAULT 'CLOSING_AND_AVERAGE' NOT NULL,
	"is_included" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "consolidation_groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"reporting_currency" text DEFAULT 'USD' NOT NULL,
	"parent_company_id" uuid,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "currencies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"symbol" text DEFAULT '$' NOT NULL,
	"decimal_places" integer DEFAULT 2 NOT NULL,
	"is_base_currency" boolean DEFAULT false NOT NULL,
	"is_functional_currency" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "employee_compensation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"employee_profile_id" uuid NOT NULL,
	"effective_from" date NOT NULL,
	"effective_to" date,
	"pay_frequency" text DEFAULT 'MONTHLY' NOT NULL,
	"currency_code" text DEFAULT 'USD' NOT NULL,
	"basic_salary" numeric(19, 4) NOT NULL,
	"allowances_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"deductions_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"tax_withholding_percent" numeric(7, 4) DEFAULT '0.0000' NOT NULL,
	"employer_contribution_percent" numeric(7, 4) DEFAULT '0.0000' NOT NULL,
	"payment_method" text DEFAULT 'BANK_TRANSFER' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "exchange_rates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"from_currency" text NOT NULL,
	"to_currency" text NOT NULL,
	"rate_type" text DEFAULT 'SPOT' NOT NULL,
	"rate" numeric(20, 8) NOT NULL,
	"effective_date" date NOT NULL,
	"source" text DEFAULT 'MANUAL' NOT NULL,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fx_revaluations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"revaluation_key" text NOT NULL,
	"period_end_date" date NOT NULL,
	"account_id" uuid NOT NULL,
	"foreign_currency" text NOT NULL,
	"functional_currency" text NOT NULL,
	"foreign_balance" numeric(19, 4) NOT NULL,
	"carrying_functional_amount" numeric(19, 4) NOT NULL,
	"closing_rate" numeric(20, 8) NOT NULL,
	"revalued_functional_amount" numeric(19, 4) NOT NULL,
	"unrealized_gain_loss" numeric(19, 4) NOT NULL,
	"journal_entry_id" uuid,
	"status" text DEFAULT 'POSTED' NOT NULL,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "intercompany_transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"group_id" uuid,
	"reference_number" text NOT NULL,
	"from_company_id" uuid NOT NULL,
	"to_company_id" uuid NOT NULL,
	"transaction_type" text NOT NULL,
	"transaction_date" date NOT NULL,
	"currency_code" text DEFAULT 'USD' NOT NULL,
	"amount" numeric(19, 4) NOT NULL,
	"description" text NOT NULL,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"approved_by_user_id" text,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payroll_components" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"component_type" text NOT NULL,
	"calculation_mode" text DEFAULT 'FIXED' NOT NULL,
	"default_value" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"gl_account_id" uuid,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payroll_payslips" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"payroll_run_id" uuid NOT NULL,
	"employee_profile_id" uuid NOT NULL,
	"basic_salary" numeric(19, 4) NOT NULL,
	"allowances_amount" numeric(19, 4) NOT NULL,
	"gross_pay" numeric(19, 4) NOT NULL,
	"deductions_amount" numeric(19, 4) NOT NULL,
	"tax_withheld" numeric(19, 4) NOT NULL,
	"net_pay" numeric(19, 4) NOT NULL,
	"employer_contribution" numeric(19, 4) NOT NULL,
	"breakdown" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payroll_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"run_number" text NOT NULL,
	"period_key" text NOT NULL,
	"period_start" date NOT NULL,
	"period_end" date NOT NULL,
	"pay_date" date NOT NULL,
	"currency_code" text DEFAULT 'USD' NOT NULL,
	"total_gross" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"total_deductions" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"total_tax_withheld" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"total_net_pay" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"total_employer_contributions" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"employee_count" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"journal_entry_id" uuid,
	"payment_journal_entry_id" uuid,
	"reversal_journal_entry_id" uuid,
	"created_by_user_id" text NOT NULL,
	"approved_by_user_id" text,
	"finalized_by_user_id" text,
	"finalized_at" timestamp,
	"idempotency_key" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payroll_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"run_prefix" text DEFAULT 'PAY-' NOT NULL,
	"next_run_number" integer DEFAULT 1 NOT NULL,
	"default_frequency" text DEFAULT 'MONTHLY' NOT NULL,
	"salary_expense_account_id" uuid,
	"salary_payable_account_id" uuid,
	"tax_payable_account_id" uuid,
	"employer_contribution_expense_account_id" uuid,
	"employer_contribution_payable_account_id" uuid,
	"allow_self_approval" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "project_cost_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"cost_type" text NOT NULL,
	"source_type" text NOT NULL,
	"source_id" text,
	"entry_date" date NOT NULL,
	"description" text NOT NULL,
	"amount" numeric(19, 4) NOT NULL,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "project_tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"is_billable" boolean DEFAULT true NOT NULL,
	"hourly_billing_rate" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"estimated_hours" numeric(10, 2) DEFAULT '0.00' NOT NULL,
	"status" text DEFAULT 'OPEN' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "project_timesheets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"task_id" uuid,
	"employee_profile_id" uuid NOT NULL,
	"work_date" date NOT NULL,
	"hours" numeric(10, 2) NOT NULL,
	"is_billable" boolean DEFAULT true NOT NULL,
	"billing_rate" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"cost_rate" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"billable_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"labor_cost_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"notes" text,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"approved_by_user_id" text,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"customer_contact_id" uuid,
	"manager_user_id" text,
	"cost_center_code" text,
	"billing_method" text DEFAULT 'TIME_AND_MATERIAL' NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date,
	"budget_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"estimated_cost" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"currency_code" text DEFAULT 'USD' NOT NULL,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recurring_execution_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"schedule_id" uuid NOT NULL,
	"run_date" date NOT NULL,
	"idempotency_key" text NOT NULL,
	"status" text NOT NULL,
	"generated_resource_type" text,
	"generated_resource_id" text,
	"attempt_count" integer DEFAULT 1 NOT NULL,
	"error_message" text,
	"executed_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recurring_schedules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"name" text NOT NULL,
	"transaction_type" text NOT NULL,
	"frequency" text DEFAULT 'MONTHLY' NOT NULL,
	"interval_count" integer DEFAULT 1 NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date,
	"next_run_date" date NOT NULL,
	"last_run_date" date,
	"max_retries" integer DEFAULT 3 NOT NULL,
	"template_payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "retention_policies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"document_type" text NOT NULL,
	"retention_years" integer DEFAULT 7 NOT NULL,
	"notes" text,
	"updated_by_user_id" text NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "automation_rules" ADD CONSTRAINT "automation_rules_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_rules" ADD CONSTRAINT "automation_rules_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compliance_checklists" ADD CONSTRAINT "compliance_checklists_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compliance_checklists" ADD CONSTRAINT "compliance_checklists_completed_by_user_id_user_id_fk" FOREIGN KEY ("completed_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consolidation_eliminations" ADD CONSTRAINT "consolidation_eliminations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consolidation_eliminations" ADD CONSTRAINT "consolidation_eliminations_group_id_consolidation_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."consolidation_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consolidation_eliminations" ADD CONSTRAINT "consolidation_eliminations_source_intercompany_id_intercompany_transactions_id_fk" FOREIGN KEY ("source_intercompany_id") REFERENCES "public"."intercompany_transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consolidation_eliminations" ADD CONSTRAINT "consolidation_eliminations_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consolidation_group_members" ADD CONSTRAINT "consolidation_group_members_group_id_consolidation_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."consolidation_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consolidation_group_members" ADD CONSTRAINT "consolidation_group_members_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consolidation_groups" ADD CONSTRAINT "consolidation_groups_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consolidation_groups" ADD CONSTRAINT "consolidation_groups_parent_company_id_companies_id_fk" FOREIGN KEY ("parent_company_id") REFERENCES "public"."companies"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consolidation_groups" ADD CONSTRAINT "consolidation_groups_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "currencies" ADD CONSTRAINT "currencies_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_compensation" ADD CONSTRAINT "employee_compensation_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_compensation" ADD CONSTRAINT "employee_compensation_employee_profile_id_employee_expense_profiles_id_fk" FOREIGN KEY ("employee_profile_id") REFERENCES "public"."employee_expense_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_compensation" ADD CONSTRAINT "employee_compensation_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exchange_rates" ADD CONSTRAINT "exchange_rates_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exchange_rates" ADD CONSTRAINT "exchange_rates_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fx_revaluations" ADD CONSTRAINT "fx_revaluations_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fx_revaluations" ADD CONSTRAINT "fx_revaluations_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fx_revaluations" ADD CONSTRAINT "fx_revaluations_journal_entry_id_journal_entries_id_fk" FOREIGN KEY ("journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fx_revaluations" ADD CONSTRAINT "fx_revaluations_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intercompany_transactions" ADD CONSTRAINT "intercompany_transactions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intercompany_transactions" ADD CONSTRAINT "intercompany_transactions_group_id_consolidation_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."consolidation_groups"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intercompany_transactions" ADD CONSTRAINT "intercompany_transactions_from_company_id_companies_id_fk" FOREIGN KEY ("from_company_id") REFERENCES "public"."companies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intercompany_transactions" ADD CONSTRAINT "intercompany_transactions_to_company_id_companies_id_fk" FOREIGN KEY ("to_company_id") REFERENCES "public"."companies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intercompany_transactions" ADD CONSTRAINT "intercompany_transactions_approved_by_user_id_user_id_fk" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intercompany_transactions" ADD CONSTRAINT "intercompany_transactions_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_components" ADD CONSTRAINT "payroll_components_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_components" ADD CONSTRAINT "payroll_components_gl_account_id_accounts_id_fk" FOREIGN KEY ("gl_account_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_payslips" ADD CONSTRAINT "payroll_payslips_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_payslips" ADD CONSTRAINT "payroll_payslips_payroll_run_id_payroll_runs_id_fk" FOREIGN KEY ("payroll_run_id") REFERENCES "public"."payroll_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_payslips" ADD CONSTRAINT "payroll_payslips_employee_profile_id_employee_expense_profiles_id_fk" FOREIGN KEY ("employee_profile_id") REFERENCES "public"."employee_expense_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_journal_entry_id_journal_entries_id_fk" FOREIGN KEY ("journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_payment_journal_entry_id_journal_entries_id_fk" FOREIGN KEY ("payment_journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_reversal_journal_entry_id_journal_entries_id_fk" FOREIGN KEY ("reversal_journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_approved_by_user_id_user_id_fk" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_finalized_by_user_id_user_id_fk" FOREIGN KEY ("finalized_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_settings" ADD CONSTRAINT "payroll_settings_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_settings" ADD CONSTRAINT "payroll_settings_salary_expense_account_id_accounts_id_fk" FOREIGN KEY ("salary_expense_account_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_settings" ADD CONSTRAINT "payroll_settings_salary_payable_account_id_accounts_id_fk" FOREIGN KEY ("salary_payable_account_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_settings" ADD CONSTRAINT "payroll_settings_tax_payable_account_id_accounts_id_fk" FOREIGN KEY ("tax_payable_account_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_settings" ADD CONSTRAINT "payroll_settings_employer_contribution_expense_account_id_accounts_id_fk" FOREIGN KEY ("employer_contribution_expense_account_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_settings" ADD CONSTRAINT "payroll_settings_employer_contribution_payable_account_id_accounts_id_fk" FOREIGN KEY ("employer_contribution_payable_account_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_cost_entries" ADD CONSTRAINT "project_cost_entries_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_cost_entries" ADD CONSTRAINT "project_cost_entries_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_cost_entries" ADD CONSTRAINT "project_cost_entries_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_tasks" ADD CONSTRAINT "project_tasks_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_tasks" ADD CONSTRAINT "project_tasks_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_timesheets" ADD CONSTRAINT "project_timesheets_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_timesheets" ADD CONSTRAINT "project_timesheets_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_timesheets" ADD CONSTRAINT "project_timesheets_task_id_project_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."project_tasks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_timesheets" ADD CONSTRAINT "project_timesheets_employee_profile_id_employee_expense_profiles_id_fk" FOREIGN KEY ("employee_profile_id") REFERENCES "public"."employee_expense_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_timesheets" ADD CONSTRAINT "project_timesheets_approved_by_user_id_user_id_fk" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_timesheets" ADD CONSTRAINT "project_timesheets_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_customer_contact_id_contacts_id_fk" FOREIGN KEY ("customer_contact_id") REFERENCES "public"."contacts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_manager_user_id_user_id_fk" FOREIGN KEY ("manager_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_execution_logs" ADD CONSTRAINT "recurring_execution_logs_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_execution_logs" ADD CONSTRAINT "recurring_execution_logs_schedule_id_recurring_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."recurring_schedules"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_schedules" ADD CONSTRAINT "recurring_schedules_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_schedules" ADD CONSTRAINT "recurring_schedules_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retention_policies" ADD CONSTRAINT "retention_policies_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retention_policies" ADD CONSTRAINT "retention_policies_updated_by_user_id_user_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "automation_rules_company_active_idx" ON "automation_rules" USING btree ("company_id","is_active");--> statement-breakpoint
CREATE UNIQUE INDEX "compliance_checklists_comp_period_code_uidx" ON "compliance_checklists" USING btree ("company_id","period_key","item_code");--> statement-breakpoint
CREATE INDEX "consolidation_elim_group_period_idx" ON "consolidation_eliminations" USING btree ("group_id","period_key");--> statement-breakpoint
CREATE UNIQUE INDEX "consolidation_members_group_comp_uidx" ON "consolidation_group_members" USING btree ("group_id","company_id");--> statement-breakpoint
CREATE UNIQUE INDEX "consolidation_groups_org_code_uidx" ON "consolidation_groups" USING btree ("organization_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "currencies_company_code_uidx" ON "currencies" USING btree ("company_id","code");--> statement-breakpoint
CREATE INDEX "employee_comp_company_emp_idx" ON "employee_compensation" USING btree ("company_id","employee_profile_id");--> statement-breakpoint
CREATE INDEX "employee_comp_eff_idx" ON "employee_compensation" USING btree ("company_id","effective_from");--> statement-breakpoint
CREATE UNIQUE INDEX "exchange_rates_company_pair_type_date_uidx" ON "exchange_rates" USING btree ("company_id","from_currency","to_currency","rate_type","effective_date");--> statement-breakpoint
CREATE INDEX "exchange_rates_lookup_idx" ON "exchange_rates" USING btree ("company_id","from_currency","to_currency","effective_date");--> statement-breakpoint
CREATE UNIQUE INDEX "fx_revaluations_company_key_uidx" ON "fx_revaluations" USING btree ("company_id","revaluation_key");--> statement-breakpoint
CREATE INDEX "fx_revaluations_company_date_idx" ON "fx_revaluations" USING btree ("company_id","period_end_date");--> statement-breakpoint
CREATE UNIQUE INDEX "intercompany_tx_org_ref_uidx" ON "intercompany_transactions" USING btree ("organization_id","reference_number");--> statement-breakpoint
CREATE INDEX "intercompany_tx_org_status_idx" ON "intercompany_transactions" USING btree ("organization_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "payroll_components_company_code_uidx" ON "payroll_components" USING btree ("company_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "payroll_payslips_run_emp_uidx" ON "payroll_payslips" USING btree ("payroll_run_id","employee_profile_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payroll_runs_company_num_uidx" ON "payroll_runs" USING btree ("company_id","run_number");--> statement-breakpoint
CREATE UNIQUE INDEX "payroll_runs_company_period_uidx" ON "payroll_runs" USING btree ("company_id","period_key");--> statement-breakpoint
CREATE INDEX "payroll_runs_company_status_idx" ON "payroll_runs" USING btree ("company_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "payroll_settings_company_uidx" ON "payroll_settings" USING btree ("company_id");--> statement-breakpoint
CREATE INDEX "project_cost_entries_project_idx" ON "project_cost_entries" USING btree ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "project_tasks_project_code_uidx" ON "project_tasks" USING btree ("project_id","code");--> statement-breakpoint
CREATE INDEX "project_timesheets_project_idx" ON "project_timesheets" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "project_timesheets_company_status_idx" ON "project_timesheets" USING btree ("company_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "projects_company_code_uidx" ON "projects" USING btree ("company_id","code");--> statement-breakpoint
CREATE INDEX "projects_company_status_idx" ON "projects" USING btree ("company_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "recurring_exec_company_idem_uidx" ON "recurring_execution_logs" USING btree ("company_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "recurring_exec_schedule_idx" ON "recurring_execution_logs" USING btree ("schedule_id");--> statement-breakpoint
CREATE INDEX "recurring_schedules_company_status_idx" ON "recurring_schedules" USING btree ("company_id","status");--> statement-breakpoint
CREATE INDEX "recurring_schedules_next_run_idx" ON "recurring_schedules" USING btree ("company_id","next_run_date");--> statement-breakpoint
CREATE UNIQUE INDEX "retention_policies_comp_doctype_uidx" ON "retention_policies" USING btree ("company_id","document_type");