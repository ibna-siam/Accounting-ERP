CREATE TABLE "bank_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"linked_account_id" uuid NOT NULL,
	"account_name" text NOT NULL,
	"bank_name" text NOT NULL,
	"account_holder_name" text,
	"account_number_masked" text,
	"account_number_last4" text,
	"branch_name" text,
	"routing_number_masked" text,
	"account_type" text DEFAULT 'CHECKING' NOT NULL,
	"currency_code" text DEFAULT 'USD' NOT NULL,
	"opening_balance" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"opening_balance_date" date,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"notes" text,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bank_reconciliations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"bank_account_id" uuid NOT NULL,
	"statement_start_date" date NOT NULL,
	"statement_end_date" date NOT NULL,
	"statement_opening_balance" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"statement_closing_balance" numeric(19, 4) NOT NULL,
	"book_opening_balance" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"book_closing_balance" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"reconciliation_difference" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"status" text DEFAULT 'IN_PROGRESS' NOT NULL,
	"created_by_user_id" text NOT NULL,
	"completed_by_user_id" text,
	"completed_at" timestamp,
	"reopened_by_user_id" text,
	"reopened_at" timestamp,
	"reopened_reason" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bank_statement_imports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"bank_account_id" uuid NOT NULL,
	"file_name" text NOT NULL,
	"file_size_bytes" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'IMPORTED' NOT NULL,
	"total_rows" integer DEFAULT 0 NOT NULL,
	"imported_rows" integer DEFAULT 0 NOT NULL,
	"duplicate_rows" integer DEFAULT 0 NOT NULL,
	"error_rows" integer DEFAULT 0 NOT NULL,
	"column_mapping" jsonb,
	"error_summary" jsonb,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bank_statement_transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"bank_account_id" uuid NOT NULL,
	"import_batch_id" uuid,
	"transaction_date" date NOT NULL,
	"value_date" date,
	"transaction_type" text DEFAULT 'DEPOSIT' NOT NULL,
	"reference" text,
	"description" text NOT NULL,
	"counterparty" text,
	"debit_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"credit_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"signed_amount" numeric(19, 4) NOT NULL,
	"currency_code" text DEFAULT 'USD' NOT NULL,
	"source" text DEFAULT 'CSV_IMPORT' NOT NULL,
	"external_transaction_id" text,
	"duplicate_fingerprint" text NOT NULL,
	"matching_status" text DEFAULT 'UNMATCHED' NOT NULL,
	"reconciliation_status" text DEFAULT 'UNRECONCILED' NOT NULL,
	"reconciliation_id" uuid,
	"linked_journal_entry_id" uuid,
	"notes" text,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bank_transaction_matches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"bank_account_id" uuid NOT NULL,
	"statement_transaction_id" uuid NOT NULL,
	"journal_entry_id" uuid NOT NULL,
	"journal_line_id" uuid NOT NULL,
	"match_type" text DEFAULT 'EXISTING_LEDGER' NOT NULL,
	"match_reason" text,
	"matched_amount" numeric(19, 4) NOT NULL,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"matched_by_user_id" text NOT NULL,
	"matched_at" timestamp DEFAULT now() NOT NULL,
	"unmatched_by_user_id" text,
	"unmatched_at" timestamp,
	"unmatched_reason" text
);
--> statement-breakpoint
CREATE TABLE "bank_transfers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"source_bank_account_id" uuid NOT NULL,
	"destination_bank_account_id" uuid NOT NULL,
	"transfer_date" date NOT NULL,
	"amount" numeric(19, 4) NOT NULL,
	"currency_code" text DEFAULT 'USD' NOT NULL,
	"reference" text,
	"description" text NOT NULL,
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
ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_linked_account_id_accounts_id_fk" FOREIGN KEY ("linked_account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_reconciliations" ADD CONSTRAINT "bank_reconciliations_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_reconciliations" ADD CONSTRAINT "bank_reconciliations_bank_account_id_bank_accounts_id_fk" FOREIGN KEY ("bank_account_id") REFERENCES "public"."bank_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_reconciliations" ADD CONSTRAINT "bank_reconciliations_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_reconciliations" ADD CONSTRAINT "bank_reconciliations_completed_by_user_id_user_id_fk" FOREIGN KEY ("completed_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_reconciliations" ADD CONSTRAINT "bank_reconciliations_reopened_by_user_id_user_id_fk" FOREIGN KEY ("reopened_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_statement_imports" ADD CONSTRAINT "bank_statement_imports_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_statement_imports" ADD CONSTRAINT "bank_statement_imports_bank_account_id_bank_accounts_id_fk" FOREIGN KEY ("bank_account_id") REFERENCES "public"."bank_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_statement_imports" ADD CONSTRAINT "bank_statement_imports_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_statement_transactions" ADD CONSTRAINT "bank_statement_transactions_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_statement_transactions" ADD CONSTRAINT "bank_statement_transactions_bank_account_id_bank_accounts_id_fk" FOREIGN KEY ("bank_account_id") REFERENCES "public"."bank_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_statement_transactions" ADD CONSTRAINT "bank_statement_transactions_import_batch_id_bank_statement_imports_id_fk" FOREIGN KEY ("import_batch_id") REFERENCES "public"."bank_statement_imports"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_statement_transactions" ADD CONSTRAINT "bank_statement_transactions_reconciliation_id_bank_reconciliations_id_fk" FOREIGN KEY ("reconciliation_id") REFERENCES "public"."bank_reconciliations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_statement_transactions" ADD CONSTRAINT "bank_statement_transactions_linked_journal_entry_id_journal_entries_id_fk" FOREIGN KEY ("linked_journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_statement_transactions" ADD CONSTRAINT "bank_statement_transactions_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_transaction_matches" ADD CONSTRAINT "bank_transaction_matches_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_transaction_matches" ADD CONSTRAINT "bank_transaction_matches_bank_account_id_bank_accounts_id_fk" FOREIGN KEY ("bank_account_id") REFERENCES "public"."bank_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_transaction_matches" ADD CONSTRAINT "bank_transaction_matches_statement_transaction_id_bank_statement_transactions_id_fk" FOREIGN KEY ("statement_transaction_id") REFERENCES "public"."bank_statement_transactions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_transaction_matches" ADD CONSTRAINT "bank_transaction_matches_journal_entry_id_journal_entries_id_fk" FOREIGN KEY ("journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_transaction_matches" ADD CONSTRAINT "bank_transaction_matches_journal_line_id_journal_lines_id_fk" FOREIGN KEY ("journal_line_id") REFERENCES "public"."journal_lines"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_transaction_matches" ADD CONSTRAINT "bank_transaction_matches_matched_by_user_id_user_id_fk" FOREIGN KEY ("matched_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_transaction_matches" ADD CONSTRAINT "bank_transaction_matches_unmatched_by_user_id_user_id_fk" FOREIGN KEY ("unmatched_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_transfers" ADD CONSTRAINT "bank_transfers_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_transfers" ADD CONSTRAINT "bank_transfers_source_bank_account_id_bank_accounts_id_fk" FOREIGN KEY ("source_bank_account_id") REFERENCES "public"."bank_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_transfers" ADD CONSTRAINT "bank_transfers_destination_bank_account_id_bank_accounts_id_fk" FOREIGN KEY ("destination_bank_account_id") REFERENCES "public"."bank_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_transfers" ADD CONSTRAINT "bank_transfers_journal_entry_id_journal_entries_id_fk" FOREIGN KEY ("journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_transfers" ADD CONSTRAINT "bank_transfers_reversal_journal_entry_id_journal_entries_id_fk" FOREIGN KEY ("reversal_journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_transfers" ADD CONSTRAINT "bank_transfers_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "bank_accounts_company_linked_acc_idx" ON "bank_accounts" USING btree ("company_id","linked_account_id");--> statement-breakpoint
CREATE INDEX "bank_accounts_company_status_idx" ON "bank_accounts" USING btree ("company_id","status");--> statement-breakpoint
CREATE INDEX "bank_reconciliations_company_bank_idx" ON "bank_reconciliations" USING btree ("company_id","bank_account_id");--> statement-breakpoint
CREATE INDEX "bank_reconciliations_status_idx" ON "bank_reconciliations" USING btree ("company_id","status");--> statement-breakpoint
CREATE INDEX "bank_statement_imports_company_bank_idx" ON "bank_statement_imports" USING btree ("company_id","bank_account_id");--> statement-breakpoint
CREATE UNIQUE INDEX "bank_stmt_tx_external_id_idx" ON "bank_statement_transactions" USING btree ("company_id","bank_account_id","external_transaction_id");--> statement-breakpoint
CREATE INDEX "bank_stmt_tx_company_bank_date_idx" ON "bank_statement_transactions" USING btree ("company_id","bank_account_id","transaction_date");--> statement-breakpoint
CREATE INDEX "bank_stmt_tx_fingerprint_idx" ON "bank_statement_transactions" USING btree ("company_id","bank_account_id","duplicate_fingerprint");--> statement-breakpoint
CREATE INDEX "bank_stmt_tx_match_status_idx" ON "bank_statement_transactions" USING btree ("company_id","bank_account_id","matching_status");--> statement-breakpoint
CREATE INDEX "bank_tx_matches_stmt_idx" ON "bank_transaction_matches" USING btree ("statement_transaction_id");--> statement-breakpoint
CREATE INDEX "bank_tx_matches_jline_idx" ON "bank_transaction_matches" USING btree ("journal_line_id");--> statement-breakpoint
CREATE INDEX "bank_tx_matches_company_status_idx" ON "bank_transaction_matches" USING btree ("company_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "bank_transfers_company_idempotency_idx" ON "bank_transfers" USING btree ("company_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "bank_transfers_company_date_idx" ON "bank_transfers" USING btree ("company_id","transfer_date");