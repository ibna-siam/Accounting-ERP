CREATE TABLE "budget_control_overrides" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"budget_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"period_key" text NOT NULL,
	"source_type" text NOT NULL,
	"source_id" uuid NOT NULL,
	"requested_amount" numeric(19, 4) NOT NULL,
	"projected_utilization_percent" numeric(9, 4) NOT NULL,
	"reason" text NOT NULL,
	"overridden_by_user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "budget_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"budget_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"period_key" text NOT NULL,
	"department" text DEFAULT '' NOT NULL,
	"budget_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"allocation_method" text DEFAULT 'MANUAL' NOT NULL,
	"description" text,
	"notes" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "budget_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"default_frequency" text DEFAULT 'MONTHLY' NOT NULL,
	"warning_threshold_percent" numeric(7, 4) DEFAULT '80.0000' NOT NULL,
	"critical_threshold_percent" numeric(7, 4) DEFAULT '95.0000' NOT NULL,
	"control_mode" text DEFAULT 'WARNING' NOT NULL,
	"require_approval" boolean DEFAULT true NOT NULL,
	"allow_self_approval" boolean DEFAULT false NOT NULL,
	"budget_prefix" text DEFAULT 'BUD-' NOT NULL,
	"next_budget_number" integer DEFAULT 1 NOT NULL,
	"updated_by_user_id" text,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "budgets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"budget_code" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"fiscal_year" integer NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"budget_type" text DEFAULT 'OPERATING' NOT NULL,
	"scenario" text DEFAULT 'ORIGINAL' NOT NULL,
	"version_number" integer DEFAULT 1 NOT NULL,
	"parent_budget_id" uuid,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"currency_code" text DEFAULT 'USD' NOT NULL,
	"total_budget_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"revision_reason" text,
	"rejection_reason" text,
	"created_by_user_id" text NOT NULL,
	"submitted_by_user_id" text,
	"submitted_at" timestamp,
	"approved_by_user_id" text,
	"approved_at" timestamp,
	"published_by_user_id" text,
	"published_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "budget_control_overrides" ADD CONSTRAINT "budget_control_overrides_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_control_overrides" ADD CONSTRAINT "budget_control_overrides_budget_id_budgets_id_fk" FOREIGN KEY ("budget_id") REFERENCES "public"."budgets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_control_overrides" ADD CONSTRAINT "budget_control_overrides_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_control_overrides" ADD CONSTRAINT "budget_control_overrides_overridden_by_user_id_user_id_fk" FOREIGN KEY ("overridden_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_lines" ADD CONSTRAINT "budget_lines_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_lines" ADD CONSTRAINT "budget_lines_budget_id_budgets_id_fk" FOREIGN KEY ("budget_id") REFERENCES "public"."budgets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_lines" ADD CONSTRAINT "budget_lines_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_settings" ADD CONSTRAINT "budget_settings_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_settings" ADD CONSTRAINT "budget_settings_updated_by_user_id_user_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_submitted_by_user_id_user_id_fk" FOREIGN KEY ("submitted_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_approved_by_user_id_user_id_fk" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_published_by_user_id_user_id_fk" FOREIGN KEY ("published_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "budget_control_overrides_company_idx" ON "budget_control_overrides" USING btree ("company_id","budget_id");--> statement-breakpoint
CREATE UNIQUE INDEX "budget_lines_unique_dim_idx" ON "budget_lines" USING btree ("budget_id","account_id","period_key","department");--> statement-breakpoint
CREATE INDEX "budget_lines_company_account_period_idx" ON "budget_lines" USING btree ("company_id","account_id","period_key");--> statement-breakpoint
CREATE UNIQUE INDEX "budget_settings_company_idx" ON "budget_settings" USING btree ("company_id");--> statement-breakpoint
CREATE UNIQUE INDEX "budgets_company_code_idx" ON "budgets" USING btree ("company_id","budget_code");--> statement-breakpoint
CREATE INDEX "budgets_company_fy_status_idx" ON "budgets" USING btree ("company_id","fiscal_year","status");