CREATE TABLE "goods_receipt_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"grn_id" uuid NOT NULL,
	"po_line_id" uuid NOT NULL,
	"inventory_item_id" uuid,
	"description" text NOT NULL,
	"quantity_received" numeric(19, 4) NOT NULL,
	"quantity_accepted" numeric(19, 4) NOT NULL,
	"quantity_rejected" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"unit_cost" numeric(19, 4) NOT NULL,
	"total_value" numeric(19, 4) NOT NULL,
	"inventory_movement_id" uuid,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "goods_receipts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"grn_number" text NOT NULL,
	"po_id" uuid NOT NULL,
	"supplier_id" uuid NOT NULL,
	"warehouse_id" uuid NOT NULL,
	"receipt_date" date NOT NULL,
	"delivery_note_reference" text,
	"status" text DEFAULT 'POSTED' NOT NULL,
	"total_received_value" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"notes" text,
	"received_by_user_id" text NOT NULL,
	"inspected_by_user_id" text,
	"idempotency_key" text NOT NULL,
	"reversed_at" timestamp,
	"reversal_reason" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "procurement_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"po_prefix" text DEFAULT 'PO-' NOT NULL,
	"next_po_number" integer DEFAULT 1 NOT NULL,
	"requisition_prefix" text DEFAULT 'REQ-' NOT NULL,
	"next_requisition_number" integer DEFAULT 1 NOT NULL,
	"rfq_prefix" text DEFAULT 'RFQ-' NOT NULL,
	"next_rfq_number" integer DEFAULT 1 NOT NULL,
	"grn_prefix" text DEFAULT 'GRN-' NOT NULL,
	"next_grn_number" integer DEFAULT 1 NOT NULL,
	"require_po_approval" boolean DEFAULT true NOT NULL,
	"allow_self_approval" boolean DEFAULT false NOT NULL,
	"elevated_approval_threshold" numeric(19, 4) DEFAULT '10000.0000' NOT NULL,
	"allow_over_delivery" boolean DEFAULT false NOT NULL,
	"qty_tolerance_percent" numeric(7, 4) DEFAULT '0.0000' NOT NULL,
	"price_tolerance_percent" numeric(7, 4) DEFAULT '2.0000' NOT NULL,
	"amount_tolerance_value" numeric(19, 4) DEFAULT '5.0000' NOT NULL,
	"enforce_budget_commitments" boolean DEFAULT true NOT NULL,
	"updated_by_user_id" text,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "purchase_order_approvals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"po_id" uuid NOT NULL,
	"step_number" integer DEFAULT 1 NOT NULL,
	"decision" text NOT NULL,
	"actor_user_id" text NOT NULL,
	"comments" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "purchase_order_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"po_id" uuid NOT NULL,
	"line_sequence" integer NOT NULL,
	"inventory_item_id" uuid,
	"account_id" uuid,
	"description" text NOT NULL,
	"quantity_ordered" numeric(19, 4) NOT NULL,
	"unit_code" text DEFAULT 'PCS' NOT NULL,
	"unit_price" numeric(19, 4) NOT NULL,
	"discount_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"tax_rate_percent" numeric(7, 4) DEFAULT '0.0000' NOT NULL,
	"tax_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"line_total" numeric(19, 4) NOT NULL,
	"quantity_received" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"quantity_billed" numeric(19, 4) DEFAULT '0.0000' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "purchase_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"po_number" text NOT NULL,
	"revision_number" integer DEFAULT 1 NOT NULL,
	"parent_po_id" uuid,
	"revision_reason" text,
	"supplier_id" uuid NOT NULL,
	"requisition_id" uuid,
	"quotation_id" uuid,
	"warehouse_id" uuid,
	"order_date" date NOT NULL,
	"expected_delivery_date" date,
	"currency_code" text DEFAULT 'USD' NOT NULL,
	"payment_terms_days" integer DEFAULT 30 NOT NULL,
	"subtotal" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"discount_total" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"tax_total" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"shipping_charge" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"total_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"received_value" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"billed_value" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"open_commitment_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"billing_status" text DEFAULT 'UNBILLED' NOT NULL,
	"supplier_acceptance_status" text DEFAULT 'PENDING' NOT NULL,
	"notes" text,
	"terms" text,
	"rejection_reason" text,
	"created_by_user_id" text NOT NULL,
	"submitted_by_user_id" text,
	"approved_by_user_id" text,
	"approved_at" timestamp,
	"issued_by_user_id" text,
	"issued_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "purchase_requisition_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"requisition_id" uuid NOT NULL,
	"line_sequence" integer NOT NULL,
	"inventory_item_id" uuid,
	"expense_account_id" uuid,
	"description" text NOT NULL,
	"quantity" numeric(19, 4) NOT NULL,
	"unit_code" text DEFAULT 'PCS' NOT NULL,
	"estimated_unit_cost" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"estimated_total" numeric(19, 4) DEFAULT '0.0000' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "purchase_requisitions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"requisition_number" text NOT NULL,
	"requested_by_user_id" text NOT NULL,
	"department" text DEFAULT '' NOT NULL,
	"requisition_date" date NOT NULL,
	"required_date" date NOT NULL,
	"preferred_supplier_id" uuid,
	"currency_code" text DEFAULT 'USD' NOT NULL,
	"estimated_total" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"justification" text,
	"notes" text,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"approved_by_user_id" text,
	"approved_at" timestamp,
	"rejection_reason" text,
	"converted_po_id" uuid,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "supplier_quotation_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"rfq_number" text NOT NULL,
	"requisition_id" uuid,
	"title" text NOT NULL,
	"request_date" date NOT NULL,
	"response_deadline" date NOT NULL,
	"required_delivery_date" date,
	"terms" text,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"invited_supplier_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"requested_items" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "supplier_quotations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"rfq_id" uuid,
	"supplier_id" uuid NOT NULL,
	"quotation_reference" text NOT NULL,
	"quotation_date" date NOT NULL,
	"valid_until" date,
	"currency_code" text DEFAULT 'USD' NOT NULL,
	"subtotal" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"discount_total" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"tax_total" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"delivery_charge" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"total_amount" numeric(19, 4) DEFAULT '0.0000' NOT NULL,
	"estimated_delivery_days" integer,
	"payment_terms_days" integer,
	"status" text DEFAULT 'RECORDED' NOT NULL,
	"selection_justification" text,
	"selected_by_user_id" text,
	"notes" text,
	"lines" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "three_way_matches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"po_id" uuid NOT NULL,
	"grn_id" uuid,
	"bill_id" uuid NOT NULL,
	"status" text NOT NULL,
	"ordered_qty" numeric(19, 4) NOT NULL,
	"received_qty" numeric(19, 4) NOT NULL,
	"billed_qty" numeric(19, 4) NOT NULL,
	"po_amount" numeric(19, 4) NOT NULL,
	"bill_amount" numeric(19, 4) NOT NULL,
	"quantity_variance" numeric(19, 4) NOT NULL,
	"amount_variance" numeric(19, 4) NOT NULL,
	"within_tolerance" boolean DEFAULT false NOT NULL,
	"exception_reason" text,
	"resolved_by_user_id" text,
	"resolved_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "goods_receipt_lines" ADD CONSTRAINT "goods_receipt_lines_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_receipt_lines" ADD CONSTRAINT "goods_receipt_lines_grn_id_goods_receipts_id_fk" FOREIGN KEY ("grn_id") REFERENCES "public"."goods_receipts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_receipt_lines" ADD CONSTRAINT "goods_receipt_lines_po_line_id_purchase_order_lines_id_fk" FOREIGN KEY ("po_line_id") REFERENCES "public"."purchase_order_lines"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_receipt_lines" ADD CONSTRAINT "goods_receipt_lines_inventory_item_id_inventory_items_id_fk" FOREIGN KEY ("inventory_item_id") REFERENCES "public"."inventory_items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_receipt_lines" ADD CONSTRAINT "goods_receipt_lines_inventory_movement_id_inventory_movements_id_fk" FOREIGN KEY ("inventory_movement_id") REFERENCES "public"."inventory_movements"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_po_id_purchase_orders_id_fk" FOREIGN KEY ("po_id") REFERENCES "public"."purchase_orders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_supplier_id_contacts_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."contacts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_warehouse_id_inventory_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "public"."inventory_warehouses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_received_by_user_id_user_id_fk" FOREIGN KEY ("received_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_inspected_by_user_id_user_id_fk" FOREIGN KEY ("inspected_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "procurement_settings" ADD CONSTRAINT "procurement_settings_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "procurement_settings" ADD CONSTRAINT "procurement_settings_updated_by_user_id_user_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_order_approvals" ADD CONSTRAINT "purchase_order_approvals_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_order_approvals" ADD CONSTRAINT "purchase_order_approvals_po_id_purchase_orders_id_fk" FOREIGN KEY ("po_id") REFERENCES "public"."purchase_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_order_approvals" ADD CONSTRAINT "purchase_order_approvals_actor_user_id_user_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_po_id_purchase_orders_id_fk" FOREIGN KEY ("po_id") REFERENCES "public"."purchase_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_inventory_item_id_inventory_items_id_fk" FOREIGN KEY ("inventory_item_id") REFERENCES "public"."inventory_items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_supplier_id_contacts_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."contacts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_requisition_id_purchase_requisitions_id_fk" FOREIGN KEY ("requisition_id") REFERENCES "public"."purchase_requisitions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_quotation_id_supplier_quotations_id_fk" FOREIGN KEY ("quotation_id") REFERENCES "public"."supplier_quotations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_warehouse_id_inventory_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "public"."inventory_warehouses"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_submitted_by_user_id_user_id_fk" FOREIGN KEY ("submitted_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_approved_by_user_id_user_id_fk" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_issued_by_user_id_user_id_fk" FOREIGN KEY ("issued_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_requisition_lines" ADD CONSTRAINT "purchase_requisition_lines_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_requisition_lines" ADD CONSTRAINT "purchase_requisition_lines_requisition_id_purchase_requisitions_id_fk" FOREIGN KEY ("requisition_id") REFERENCES "public"."purchase_requisitions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_requisition_lines" ADD CONSTRAINT "purchase_requisition_lines_inventory_item_id_inventory_items_id_fk" FOREIGN KEY ("inventory_item_id") REFERENCES "public"."inventory_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_requisition_lines" ADD CONSTRAINT "purchase_requisition_lines_expense_account_id_accounts_id_fk" FOREIGN KEY ("expense_account_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_requisitions" ADD CONSTRAINT "purchase_requisitions_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_requisitions" ADD CONSTRAINT "purchase_requisitions_requested_by_user_id_user_id_fk" FOREIGN KEY ("requested_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_requisitions" ADD CONSTRAINT "purchase_requisitions_preferred_supplier_id_contacts_id_fk" FOREIGN KEY ("preferred_supplier_id") REFERENCES "public"."contacts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_requisitions" ADD CONSTRAINT "purchase_requisitions_approved_by_user_id_user_id_fk" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_quotation_requests" ADD CONSTRAINT "supplier_quotation_requests_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_quotation_requests" ADD CONSTRAINT "supplier_quotation_requests_requisition_id_purchase_requisitions_id_fk" FOREIGN KEY ("requisition_id") REFERENCES "public"."purchase_requisitions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_quotation_requests" ADD CONSTRAINT "supplier_quotation_requests_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_quotations" ADD CONSTRAINT "supplier_quotations_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_quotations" ADD CONSTRAINT "supplier_quotations_rfq_id_supplier_quotation_requests_id_fk" FOREIGN KEY ("rfq_id") REFERENCES "public"."supplier_quotation_requests"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_quotations" ADD CONSTRAINT "supplier_quotations_supplier_id_contacts_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."contacts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_quotations" ADD CONSTRAINT "supplier_quotations_selected_by_user_id_user_id_fk" FOREIGN KEY ("selected_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_quotations" ADD CONSTRAINT "supplier_quotations_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "three_way_matches" ADD CONSTRAINT "three_way_matches_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "three_way_matches" ADD CONSTRAINT "three_way_matches_po_id_purchase_orders_id_fk" FOREIGN KEY ("po_id") REFERENCES "public"."purchase_orders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "three_way_matches" ADD CONSTRAINT "three_way_matches_grn_id_goods_receipts_id_fk" FOREIGN KEY ("grn_id") REFERENCES "public"."goods_receipts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "three_way_matches" ADD CONSTRAINT "three_way_matches_bill_id_supplier_bills_id_fk" FOREIGN KEY ("bill_id") REFERENCES "public"."supplier_bills"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "three_way_matches" ADD CONSTRAINT "three_way_matches_resolved_by_user_id_user_id_fk" FOREIGN KEY ("resolved_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "goods_receipt_lines_grn_idx" ON "goods_receipt_lines" USING btree ("grn_id");--> statement-breakpoint
CREATE UNIQUE INDEX "goods_receipts_company_num_idx" ON "goods_receipts" USING btree ("company_id","grn_number");--> statement-breakpoint
CREATE UNIQUE INDEX "goods_receipts_company_idem_idx" ON "goods_receipts" USING btree ("company_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "goods_receipts_company_po_idx" ON "goods_receipts" USING btree ("company_id","po_id");--> statement-breakpoint
CREATE UNIQUE INDEX "procurement_settings_company_idx" ON "procurement_settings" USING btree ("company_id");--> statement-breakpoint
CREATE INDEX "purchase_order_approvals_po_idx" ON "purchase_order_approvals" USING btree ("po_id");--> statement-breakpoint
CREATE INDEX "purchase_order_lines_po_idx" ON "purchase_order_lines" USING btree ("po_id");--> statement-breakpoint
CREATE UNIQUE INDEX "purchase_orders_company_num_rev_idx" ON "purchase_orders" USING btree ("company_id","po_number","revision_number");--> statement-breakpoint
CREATE INDEX "purchase_orders_company_status_idx" ON "purchase_orders" USING btree ("company_id","status");--> statement-breakpoint
CREATE INDEX "purchase_orders_company_supplier_idx" ON "purchase_orders" USING btree ("company_id","supplier_id");--> statement-breakpoint
CREATE INDEX "purchase_requisition_lines_req_idx" ON "purchase_requisition_lines" USING btree ("requisition_id");--> statement-breakpoint
CREATE UNIQUE INDEX "purchase_requisitions_company_num_idx" ON "purchase_requisitions" USING btree ("company_id","requisition_number");--> statement-breakpoint
CREATE INDEX "purchase_requisitions_company_status_idx" ON "purchase_requisitions" USING btree ("company_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "supplier_rfq_company_num_idx" ON "supplier_quotation_requests" USING btree ("company_id","rfq_number");--> statement-breakpoint
CREATE INDEX "supplier_rfq_company_status_idx" ON "supplier_quotation_requests" USING btree ("company_id","status");--> statement-breakpoint
CREATE INDEX "supplier_quotations_company_rfq_idx" ON "supplier_quotations" USING btree ("company_id","rfq_id");--> statement-breakpoint
CREATE INDEX "supplier_quotations_company_supplier_idx" ON "supplier_quotations" USING btree ("company_id","supplier_id");--> statement-breakpoint
CREATE UNIQUE INDEX "three_way_matches_company_po_bill_idx" ON "three_way_matches" USING btree ("company_id","po_id","bill_id");--> statement-breakpoint
CREATE INDEX "three_way_matches_company_status_idx" ON "three_way_matches" USING btree ("company_id","status");