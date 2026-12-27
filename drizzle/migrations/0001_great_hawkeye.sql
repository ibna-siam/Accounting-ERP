CREATE TABLE "accounting_idempotency_keys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"idempotency_key" text NOT NULL,
	"operation" text NOT NULL,
	"resource_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "accounting_periods" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"name" text NOT NULL,
	"fiscal_year" integer NOT NULL,
	"period_start" date NOT NULL,
	"period_end" date NOT NULL,
	"status" text DEFAULT 'OPEN' NOT NULL,
	"closed_by_user_id" text,
	"closed_at" timestamp with time zone,
	"reopened_by_user_id" text,
	"reopened_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "accounting_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"fiscal_year_start_month" smallint DEFAULT 1 NOT NULL,
	"general_lock_date" date,
	"admin_lock_date" date,
	"timezone" text DEFAULT 'UTC' NOT NULL,
	"opening_balance_posted" boolean DEFAULT false NOT NULL,
	"updated_by_user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "accounting_settings_fy_month_chk" CHECK ("accounting_settings"."fiscal_year_start_month" BETWEEN 1 AND 12)
);
--> statement-breakpoint
CREATE TABLE "accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"category" text NOT NULL,
	"subtype" text NOT NULL,
	"parent_account_id" uuid,
	"is_postable" boolean DEFAULT true NOT NULL,
	"is_system" boolean DEFAULT false NOT NULL,
	"system_code" text,
	"normal_balance" text NOT NULL,
	"cash_flow_category" text,
	"description" text,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "journal_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"journal_number" integer NOT NULL,
	"transaction_date" date NOT NULL,
	"accounting_period_id" uuid,
	"reference_number" text,
	"description" text NOT NULL,
	"source_type" text DEFAULT 'MANUAL' NOT NULL,
	"source_id" uuid,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"currency_code" char(3) DEFAULT 'USD' NOT NULL,
	"exchange_rate" numeric(20, 8) DEFAULT '1.00000000' NOT NULL,
	"total_debit" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"total_credit" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"reverses_journal_entry_id" uuid,
	"reversed_by_journal_entry_id" uuid,
	"reversal_reason" text,
	"created_by_user_id" text NOT NULL,
	"posted_by_user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"posted_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "journal_entries_non_negative_totals_chk" CHECK ("journal_entries"."total_debit" >= 0 AND "journal_entries"."total_credit" >= 0),
	CONSTRAINT "journal_entries_posted_balanced_chk" CHECK ("journal_entries"."status" = 'DRAFT' OR "journal_entries"."total_debit" = "journal_entries"."total_credit")
);
--> statement-breakpoint
CREATE TABLE "journal_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"journal_entry_id" uuid NOT NULL,
	"line_sequence" integer NOT NULL,
	"account_id" uuid NOT NULL,
	"description" text,
	"debit_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"credit_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"reference" text,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "journal_lines_non_negative_chk" CHECK ("journal_lines"."debit_amount" >= 0 AND "journal_lines"."credit_amount" >= 0),
	CONSTRAINT "journal_lines_single_side_chk" CHECK (NOT ("journal_lines"."debit_amount" > 0 AND "journal_lines"."credit_amount" > 0)),
	CONSTRAINT "journal_lines_non_zero_chk" CHECK (("journal_lines"."debit_amount" > 0 OR "journal_lines"."credit_amount" > 0))
);
--> statement-breakpoint
ALTER TABLE "accounting_idempotency_keys" ADD CONSTRAINT "accounting_idempotency_keys_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "accounting_periods" ADD CONSTRAINT "accounting_periods_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "accounting_periods" ADD CONSTRAINT "accounting_periods_closed_by_user_id_user_id_fk" FOREIGN KEY ("closed_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "accounting_periods" ADD CONSTRAINT "accounting_periods_reopened_by_user_id_user_id_fk" FOREIGN KEY ("reopened_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "accounting_settings" ADD CONSTRAINT "accounting_settings_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "accounting_settings" ADD CONSTRAINT "accounting_settings_updated_by_user_id_user_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_accounting_period_id_accounting_periods_id_fk" FOREIGN KEY ("accounting_period_id") REFERENCES "public"."accounting_periods"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_posted_by_user_id_user_id_fk" FOREIGN KEY ("posted_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_lines" ADD CONSTRAINT "journal_lines_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_lines" ADD CONSTRAINT "journal_lines_journal_entry_id_journal_entries_id_fk" FOREIGN KEY ("journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_lines" ADD CONSTRAINT "journal_lines_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "accounting_idempotency_company_key_uidx" ON "accounting_idempotency_keys" USING btree ("company_id","idempotency_key");--> statement-breakpoint
CREATE UNIQUE INDEX "accounting_periods_company_range_uidx" ON "accounting_periods" USING btree ("company_id","period_start","period_end");--> statement-breakpoint
CREATE INDEX "accounting_periods_company_status_idx" ON "accounting_periods" USING btree ("company_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "accounting_settings_company_uidx" ON "accounting_settings" USING btree ("company_id");--> statement-breakpoint
CREATE UNIQUE INDEX "accounts_company_code_uidx" ON "accounts" USING btree ("company_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "accounts_company_system_code_uidx" ON "accounts" USING btree ("company_id","system_code");--> statement-breakpoint
CREATE INDEX "accounts_company_category_idx" ON "accounts" USING btree ("company_id","category");--> statement-breakpoint
CREATE INDEX "accounts_company_status_idx" ON "accounts" USING btree ("company_id","status");--> statement-breakpoint
CREATE INDEX "accounts_parent_idx" ON "accounts" USING btree ("parent_account_id");--> statement-breakpoint
CREATE UNIQUE INDEX "journal_entries_company_number_uidx" ON "journal_entries" USING btree ("company_id","journal_number");--> statement-breakpoint
CREATE INDEX "journal_entries_company_date_idx" ON "journal_entries" USING btree ("company_id","transaction_date");--> statement-breakpoint
CREATE INDEX "journal_entries_company_status_idx" ON "journal_entries" USING btree ("company_id","status");--> statement-breakpoint
CREATE INDEX "journal_entries_source_idx" ON "journal_entries" USING btree ("company_id","source_type","source_id");--> statement-breakpoint
CREATE UNIQUE INDEX "journal_lines_entry_seq_uidx" ON "journal_lines" USING btree ("journal_entry_id","line_sequence");--> statement-breakpoint
CREATE INDEX "journal_lines_company_account_idx" ON "journal_lines" USING btree ("company_id","account_id");--> statement-breakpoint
CREATE INDEX "journal_lines_entry_idx" ON "journal_lines" USING btree ("journal_entry_id");
--> statement-breakpoint
CREATE OR REPLACE FUNCTION prevent_posted_journal_entry_mutation()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status IN ('POSTED', 'REVERSED') THEN
      RAISE EXCEPTION 'Posted or reversed journal entries cannot be deleted.';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.status IN ('POSTED', 'REVERSED') THEN
      IF OLD.status = 'POSTED'
         AND NEW.status = 'REVERSED'
         AND NEW.reversed_by_journal_entry_id IS NOT NULL
         AND OLD.reversed_by_journal_entry_id IS NULL
         AND NEW.company_id = OLD.company_id
         AND NEW.journal_number = OLD.journal_number
         AND NEW.transaction_date = OLD.transaction_date
         AND NEW.total_debit = OLD.total_debit
         AND NEW.total_credit = OLD.total_credit
         AND NEW.source_type = OLD.source_type
         AND NEW.currency_code = OLD.currency_code
         AND NEW.exchange_rate = OLD.exchange_rate THEN
        RETURN NEW;
      END IF;
      RAISE EXCEPTION 'Posted or reversed journal entries are immutable.';
    END IF;
    RETURN NEW;
  END IF;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER trg_journal_entries_immutable
BEFORE UPDATE OR DELETE ON journal_entries
FOR EACH ROW EXECUTE FUNCTION prevent_posted_journal_entry_mutation();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION prevent_posted_journal_line_mutation()
RETURNS TRIGGER AS $$
DECLARE
  parent_status text;
  target_entry_id uuid;
BEGIN
  target_entry_id := COALESCE(NEW.journal_entry_id, OLD.journal_entry_id);
  SELECT status INTO parent_status FROM journal_entries WHERE id = target_entry_id;
  IF parent_status IN ('POSTED', 'REVERSED') THEN
    RAISE EXCEPTION 'Journal lines belonging to a posted or reversed journal entry are immutable.';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER trg_journal_lines_immutable
BEFORE INSERT OR UPDATE OR DELETE ON journal_lines
FOR EACH ROW EXECUTE FUNCTION prevent_posted_journal_line_mutation();
