CREATE TABLE "customer_refunds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"refund_number" text NOT NULL,
	"return_id" uuid,
	"customer_id" uuid NOT NULL,
	"invoice_id" uuid,
	"credit_note_id" uuid NOT NULL,
	"original_payment_id" uuid,
	"cash_bank_account_id" uuid,
	"refund_method" text DEFAULT 'BANK_TRANSFER' NOT NULL,
	"refund_date" date NOT NULL,
	"currency_code" text DEFAULT 'USD' NOT NULL,
	"amount" numeric(19, 4) NOT NULL,
	"status" text DEFAULT 'PENDING_APPROVAL' NOT NULL,
	"external_reference" text,
	"notes" text,
	"journal_entry_id" uuid,
	"reversal_journal_entry_id" uuid,
	"idempotency_key" text NOT NULL,
	"requested_by_user_id" text NOT NULL,
	"approved_by_user_id" text,
	"processed_by_user_id" text,
	"reversed_by_user_id" text,
	"reversal_reason" text,
	"processed_at" timestamp,
	"reversed_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "customer_return_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"return_id" uuid NOT NULL,
	"line_sequence" integer NOT NULL,
	"sales_order_line_id" uuid,
	"invoice_line_id" uuid,
	"shipment_line_id" uuid,
	"inventory_item_id" uuid,
	"income_account_id" uuid,
	"description" text NOT NULL,
	"unit_code" text DEFAULT 'PCS' NOT NULL,
	"original_quantity" numeric(19, 4) NOT NULL,
	"previously_returned_quantity" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"requested_quantity" numeric(19, 4) NOT NULL,
	"received_quantity" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"inspected_quantity" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"restocked_quantity" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"quarantined_quantity" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"damaged_quantity" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"written_off_quantity" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"unit_price" numeric(19, 4) NOT NULL,
	"tax_rate_percent" numeric(7, 4) DEFAULT '0.0000' NOT NULL,
	"line_credit_subtotal" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"line_tax_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"line_net_credit" numeric(19, 4) DEFAULT '0.0000' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "customer_returns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"rma_number" text NOT NULL,
	"customer_id" uuid NOT NULL,
	"sales_order_id" uuid,
	"invoice_id" uuid,
	"shipment_id" uuid,
	"request_date" date NOT NULL,
	"expected_return_date" date,
	"return_reason" text NOT NULL,
	"return_description" text,
	"settlement_preference" text DEFAULT 'CREDIT_NOTE' NOT NULL,
	"currency_code" text DEFAULT 'USD' NOT NULL,
	"subtotal_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"restocking_fee_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"handling_fee_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"tax_adjustment_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"net_credit_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"refundable_balance" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"refunded_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"rejection_reason" text,
	"internal_notes" text,
	"credit_note_id" uuid,
	"created_by_user_id" text NOT NULL,
	"submitted_by_user_id" text,
	"approved_by_user_id" text,
	"approved_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "return_inspections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"return_id" uuid NOT NULL,
	"return_line_id" uuid NOT NULL,
	"warehouse_id" uuid NOT NULL,
	"inspection_date" date NOT NULL,
	"condition" text DEFAULT 'OPENED_GOOD' NOT NULL,
	"disposition" text NOT NULL,
	"quantity" numeric(19, 4) NOT NULL,
	"inventory_movement_id" uuid,
	"write_off_movement_id" uuid,
	"inspection_notes" text,
	"idempotency_key" text NOT NULL,
	"inspected_by_user_id" text NOT NULL,
	"approved_by_user_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "return_receipt_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"return_receipt_id" uuid NOT NULL,
	"return_line_id" uuid NOT NULL,
	"received_quantity" numeric(19, 4) NOT NULL,
	"damaged_on_arrival_quantity" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"missing_quantity" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "return_receipts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"receipt_number" text NOT NULL,
	"return_id" uuid NOT NULL,
	"warehouse_id" uuid NOT NULL,
	"shipment_id" uuid,
	"receipt_date" date NOT NULL,
	"delivery_reference" text,
	"notes" text,
	"idempotency_key" text NOT NULL,
	"received_by_user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sales_return_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"rma_prefix" text DEFAULT 'RMA-' NOT NULL,
	"next_rma_number" integer DEFAULT 1 NOT NULL,
	"return_receipt_prefix" text DEFAULT 'RRN-' NOT NULL,
	"next_return_receipt_number" integer DEFAULT 1 NOT NULL,
	"refund_prefix" text DEFAULT 'RFD-' NOT NULL,
	"next_refund_number" integer DEFAULT 1 NOT NULL,
	"return_window_days" integer DEFAULT 30 NOT NULL,
	"default_restocking_fee_percent" numeric(7, 4) DEFAULT '0.0000' NOT NULL,
	"restocking_fee_account_id" uuid,
	"require_return_approval" boolean DEFAULT true NOT NULL,
	"allow_self_approval" boolean DEFAULT false NOT NULL,
	"approval_threshold_amount" numeric(19, 4) DEFAULT '5000.0000' NOT NULL,
	"updated_by_user_id" text,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "customer_refunds" ADD CONSTRAINT "customer_refunds_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_refunds" ADD CONSTRAINT "customer_refunds_return_id_customer_returns_id_fk" FOREIGN KEY ("return_id") REFERENCES "public"."customer_returns"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_refunds" ADD CONSTRAINT "customer_refunds_customer_id_contacts_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."contacts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_refunds" ADD CONSTRAINT "customer_refunds_invoice_id_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoices"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_refunds" ADD CONSTRAINT "customer_refunds_credit_note_id_credit_notes_id_fk" FOREIGN KEY ("credit_note_id") REFERENCES "public"."credit_notes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_refunds" ADD CONSTRAINT "customer_refunds_original_payment_id_payments_id_fk" FOREIGN KEY ("original_payment_id") REFERENCES "public"."payments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_refunds" ADD CONSTRAINT "customer_refunds_cash_bank_account_id_accounts_id_fk" FOREIGN KEY ("cash_bank_account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_refunds" ADD CONSTRAINT "customer_refunds_journal_entry_id_journal_entries_id_fk" FOREIGN KEY ("journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_refunds" ADD CONSTRAINT "customer_refunds_reversal_journal_entry_id_journal_entries_id_fk" FOREIGN KEY ("reversal_journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_refunds" ADD CONSTRAINT "customer_refunds_requested_by_user_id_user_id_fk" FOREIGN KEY ("requested_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_refunds" ADD CONSTRAINT "customer_refunds_approved_by_user_id_user_id_fk" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_refunds" ADD CONSTRAINT "customer_refunds_processed_by_user_id_user_id_fk" FOREIGN KEY ("processed_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_refunds" ADD CONSTRAINT "customer_refunds_reversed_by_user_id_user_id_fk" FOREIGN KEY ("reversed_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_return_lines" ADD CONSTRAINT "customer_return_lines_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_return_lines" ADD CONSTRAINT "customer_return_lines_return_id_customer_returns_id_fk" FOREIGN KEY ("return_id") REFERENCES "public"."customer_returns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_return_lines" ADD CONSTRAINT "customer_return_lines_sales_order_line_id_sales_order_lines_id_fk" FOREIGN KEY ("sales_order_line_id") REFERENCES "public"."sales_order_lines"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_return_lines" ADD CONSTRAINT "customer_return_lines_invoice_line_id_invoice_lines_id_fk" FOREIGN KEY ("invoice_line_id") REFERENCES "public"."invoice_lines"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_return_lines" ADD CONSTRAINT "customer_return_lines_shipment_line_id_shipment_lines_id_fk" FOREIGN KEY ("shipment_line_id") REFERENCES "public"."shipment_lines"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_return_lines" ADD CONSTRAINT "customer_return_lines_inventory_item_id_inventory_items_id_fk" FOREIGN KEY ("inventory_item_id") REFERENCES "public"."inventory_items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_return_lines" ADD CONSTRAINT "customer_return_lines_income_account_id_accounts_id_fk" FOREIGN KEY ("income_account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_returns" ADD CONSTRAINT "customer_returns_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_returns" ADD CONSTRAINT "customer_returns_customer_id_contacts_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."contacts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_returns" ADD CONSTRAINT "customer_returns_sales_order_id_sales_orders_id_fk" FOREIGN KEY ("sales_order_id") REFERENCES "public"."sales_orders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_returns" ADD CONSTRAINT "customer_returns_invoice_id_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoices"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_returns" ADD CONSTRAINT "customer_returns_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_returns" ADD CONSTRAINT "customer_returns_credit_note_id_credit_notes_id_fk" FOREIGN KEY ("credit_note_id") REFERENCES "public"."credit_notes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_returns" ADD CONSTRAINT "customer_returns_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_returns" ADD CONSTRAINT "customer_returns_submitted_by_user_id_user_id_fk" FOREIGN KEY ("submitted_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_returns" ADD CONSTRAINT "customer_returns_approved_by_user_id_user_id_fk" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "return_inspections" ADD CONSTRAINT "return_inspections_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "return_inspections" ADD CONSTRAINT "return_inspections_return_id_customer_returns_id_fk" FOREIGN KEY ("return_id") REFERENCES "public"."customer_returns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "return_inspections" ADD CONSTRAINT "return_inspections_return_line_id_customer_return_lines_id_fk" FOREIGN KEY ("return_line_id") REFERENCES "public"."customer_return_lines"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "return_inspections" ADD CONSTRAINT "return_inspections_warehouse_id_inventory_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "public"."inventory_warehouses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "return_inspections" ADD CONSTRAINT "return_inspections_inventory_movement_id_inventory_movements_id_fk" FOREIGN KEY ("inventory_movement_id") REFERENCES "public"."inventory_movements"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "return_inspections" ADD CONSTRAINT "return_inspections_write_off_movement_id_inventory_movements_id_fk" FOREIGN KEY ("write_off_movement_id") REFERENCES "public"."inventory_movements"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "return_inspections" ADD CONSTRAINT "return_inspections_inspected_by_user_id_user_id_fk" FOREIGN KEY ("inspected_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "return_inspections" ADD CONSTRAINT "return_inspections_approved_by_user_id_user_id_fk" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "return_receipt_lines" ADD CONSTRAINT "return_receipt_lines_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "return_receipt_lines" ADD CONSTRAINT "return_receipt_lines_return_receipt_id_return_receipts_id_fk" FOREIGN KEY ("return_receipt_id") REFERENCES "public"."return_receipts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "return_receipt_lines" ADD CONSTRAINT "return_receipt_lines_return_line_id_customer_return_lines_id_fk" FOREIGN KEY ("return_line_id") REFERENCES "public"."customer_return_lines"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "return_receipts" ADD CONSTRAINT "return_receipts_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "return_receipts" ADD CONSTRAINT "return_receipts_return_id_customer_returns_id_fk" FOREIGN KEY ("return_id") REFERENCES "public"."customer_returns"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "return_receipts" ADD CONSTRAINT "return_receipts_warehouse_id_inventory_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "public"."inventory_warehouses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "return_receipts" ADD CONSTRAINT "return_receipts_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "return_receipts" ADD CONSTRAINT "return_receipts_received_by_user_id_user_id_fk" FOREIGN KEY ("received_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_return_settings" ADD CONSTRAINT "sales_return_settings_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_return_settings" ADD CONSTRAINT "sales_return_settings_restocking_fee_account_id_accounts_id_fk" FOREIGN KEY ("restocking_fee_account_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_return_settings" ADD CONSTRAINT "sales_return_settings_updated_by_user_id_user_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "customer_refunds_company_num_idx" ON "customer_refunds" USING btree ("company_id","refund_number");--> statement-breakpoint
CREATE UNIQUE INDEX "customer_refunds_company_idem_idx" ON "customer_refunds" USING btree ("company_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "customer_refunds_company_status_idx" ON "customer_refunds" USING btree ("company_id","status");--> statement-breakpoint
CREATE INDEX "customer_refunds_company_cn_idx" ON "customer_refunds" USING btree ("company_id","credit_note_id");--> statement-breakpoint
CREATE INDEX "customer_return_lines_return_idx" ON "customer_return_lines" USING btree ("return_id");--> statement-breakpoint
CREATE UNIQUE INDEX "customer_returns_company_rma_idx" ON "customer_returns" USING btree ("company_id","rma_number");--> statement-breakpoint
CREATE INDEX "customer_returns_company_status_idx" ON "customer_returns" USING btree ("company_id","status");--> statement-breakpoint
CREATE INDEX "customer_returns_company_customer_idx" ON "customer_returns" USING btree ("company_id","customer_id");--> statement-breakpoint
CREATE INDEX "customer_returns_company_invoice_idx" ON "customer_returns" USING btree ("company_id","invoice_id");--> statement-breakpoint
CREATE UNIQUE INDEX "return_inspections_company_idem_idx" ON "return_inspections" USING btree ("company_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "return_inspections_company_return_idx" ON "return_inspections" USING btree ("company_id","return_id");--> statement-breakpoint
CREATE INDEX "return_receipt_lines_rcpt_idx" ON "return_receipt_lines" USING btree ("return_receipt_id");--> statement-breakpoint
CREATE UNIQUE INDEX "return_receipts_company_num_idx" ON "return_receipts" USING btree ("company_id","receipt_number");--> statement-breakpoint
CREATE UNIQUE INDEX "return_receipts_company_idem_idx" ON "return_receipts" USING btree ("company_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "return_receipts_company_return_idx" ON "return_receipts" USING btree ("company_id","return_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sales_return_settings_company_idx" ON "sales_return_settings" USING btree ("company_id");