import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { accounts, journalEntries } from "./accounting";
import { user } from "./auth";
import { contacts } from "./contacts";
import { taxCodes } from "./tax";
import { companies } from "./tenancy";

export const EMPLOYEE_PROFILE_STATUSES = ["ACTIVE", "INACTIVE"] as const;
export type EmployeeProfileStatus = (typeof EMPLOYEE_PROFILE_STATUSES)[number];

export const EXPENSE_CATEGORY_STATUSES = ["ACTIVE", "ARCHIVED"] as const;
export type ExpenseCategoryStatus = (typeof EXPENSE_CATEGORY_STATUSES)[number];

export const EXPENSE_LINE_TYPES = ["STANDARD", "MILEAGE", "PER_DIEM"] as const;
export type ExpenseLineType = (typeof EXPENSE_LINE_TYPES)[number];

export const EXPENSE_PAYMENT_METHODS = [
  "PERSONAL_CARD",
  "CASH",
  "BANK_TRANSFER",
  "OTHER",
] as const;
export type ExpensePaymentMethod = (typeof EXPENSE_PAYMENT_METHODS)[number];

export const MILEAGE_UNITS = ["KM", "MILE"] as const;
export type MileageUnit = (typeof MILEAGE_UNITS)[number];

export const EXPENSE_CLAIM_STATUSES = [
  "DRAFT",
  "SUBMITTED",
  "MANAGER_REVIEW",
  "FINANCE_REVIEW",
  "APPROVED",
  "PARTIALLY_APPROVED",
  "REJECTED",
  "POSTED",
  "REIMBURSEMENT_PENDING",
  "REIMBURSED",
  "CLOSED",
  "CANCELLED",
] as const;
export type ExpenseClaimStatus = (typeof EXPENSE_CLAIM_STATUSES)[number];

export const EXPENSE_RECEIPT_CATEGORIES = [
  "RECEIPT",
  "INVOICE",
  "TRAVEL_DOC",
  "SUPPORTING_EVIDENCE",
] as const;
export type ExpenseReceiptCategory = (typeof EXPENSE_RECEIPT_CATEGORIES)[number];

export const EMPLOYEE_ADVANCE_STATUSES = [
  "DRAFT",
  "SUBMITTED",
  "APPROVED",
  "DISBURSEMENT_PENDING",
  "DISBURSED",
  "PARTIALLY_SETTLED",
  "SETTLED",
  "REJECTED",
  "CANCELLED",
  "REVERSED",
] as const;
export type EmployeeAdvanceStatus = (typeof EMPLOYEE_ADVANCE_STATUSES)[number];

export const ADVANCE_SETTLEMENT_TYPES = ["CLAIM_SETTLEMENT", "CASH_RETURN"] as const;
export type AdvanceSettlementType = (typeof ADVANCE_SETTLEMENT_TYPES)[number];

export const EXPENSE_REIMBURSEMENT_STATUSES = ["POSTED", "REVERSED"] as const;
export type ExpenseReimbursementStatus = (typeof EXPENSE_REIMBURSEMENT_STATUSES)[number];

export const expenseSettings = pgTable(
  "expense_settings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    claimPrefix: text("claim_prefix").notNull().default("EXP-"),
    nextClaimNumber: integer("next_claim_number").notNull().default(1),
    advancePrefix: text("advance_prefix").notNull().default("ADV-"),
    nextAdvanceNumber: integer("next_advance_number").notNull().default(1),
    reimbursementPrefix: text("reimbursement_prefix").notNull().default("RMB-"),
    nextReimbursementNumber: integer("next_reimbursement_number").notNull().default(1),
    defaultReimbursementLiabilityAccountId: uuid(
      "default_reimbursement_liability_account_id"
    ).references(() => accounts.id, { onDelete: "set null" }),
    defaultEmployeeAdvanceAccountId: uuid("default_employee_advance_account_id").references(
      () => accounts.id,
      { onDelete: "set null" }
    ),
    requireManagerReview: boolean("require_manager_review").notNull().default(true),
    requireFinanceReview: boolean("require_finance_review").notNull().default(true),
    financeReviewThreshold: numeric("finance_review_threshold", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    receiptRetentionYears: integer("receipt_retention_years").notNull().default(7),
    allowSelfApproval: boolean("allow_self_approval").notNull().default(false),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("expense_settings_company_uidx").on(t.companyId)]
);

export const employeeExpenseProfiles = pgTable(
  "employee_expense_profiles",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    employeeNumber: text("employee_number").notNull(),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    contactId: uuid("contact_id").references(() => contacts.id, { onDelete: "set null" }),
    displayName: text("display_name").notNull(),
    email: text("email"),
    jobTitle: text("job_title"),
    departmentCode: text("department_code"),
    costCenterCode: text("cost_center_code"),
    managerUserId: text("manager_user_id").references(() => user.id, { onDelete: "set null" }),
    defaultCurrency: text("default_currency").notNull().default("USD"),
    bankName: text("bank_name"),
    bankAccountNumber: text("bank_account_number"),
    status: text("status").notNull().default("ACTIVE"),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("employee_expense_profiles_company_empnum_uidx").on(
      t.companyId,
      t.employeeNumber
    ),
    index("employee_expense_profiles_company_user_idx").on(t.companyId, t.userId),
    index("employee_expense_profiles_company_status_idx").on(t.companyId, t.status),
  ]
);

export const expenseCategories = pgTable(
  "expense_categories",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    defaultExpenseAccountId: uuid("default_expense_account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "restrict" }),
    defaultTaxCodeId: uuid("default_tax_code_id").references(() => taxCodes.id, {
      onDelete: "set null",
    }),
    taxTreatment: text("tax_treatment").notNull().default("EXCLUSIVE"),
    requiresReceipt: boolean("requires_receipt").notNull().default(true),
    requiresApproval: boolean("requires_approval").notNull().default(true),
    maxClaimAmount: numeric("max_claim_amount", { precision: 19, scale: 4 }),
    enforceBudgetControl: boolean("enforce_budget_control").notNull().default(true),
    status: text("status").notNull().default("ACTIVE"),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("expense_categories_company_code_uidx").on(t.companyId, t.code),
    index("expense_categories_company_status_idx").on(t.companyId, t.status),
  ]
);

export const expensePolicies = pgTable(
  "expense_policies",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    maxSingleExpenseAmount: numeric("max_single_expense_amount", { precision: 19, scale: 4 }),
    maxClaimTotalAmount: numeric("max_claim_total_amount", { precision: 19, scale: 4 }),
    receiptRequiredAboveAmount: numeric("receipt_required_above_amount", {
      precision: 19,
      scale: 4,
    }),
    submissionDeadlineDays: integer("submission_deadline_days"),
    managerApprovalThreshold: numeric("manager_approval_threshold", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    financeApprovalThreshold: numeric("finance_approval_threshold", { precision: 19, scale: 4 })
      .notNull()
      .default("500.0000"),
    mileageRatePerUnit: numeric("mileage_rate_per_unit", { precision: 19, scale: 4 }),
    mileageUnit: text("mileage_unit").notNull().default("KM"),
    perDiemDailyRate: numeric("per_diem_daily_rate", { precision: 19, scale: 4 }),
    allowedCategoryIds: jsonb("allowed_category_ids").$type<string[]>().notNull().default([]),
    allowPolicyExceptions: boolean("allow_policy_exceptions").notNull().default(true),
    isActive: boolean("is_active").notNull().default(true),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("expense_policies_company_code_uidx").on(t.companyId, t.code)]
);

export const expenseClaims = pgTable(
  "expense_claims",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    claimNumber: text("claim_number").notNull(),
    employeeProfileId: uuid("employee_profile_id")
      .notNull()
      .references(() => employeeExpenseProfiles.id, { onDelete: "restrict" }),
    policyId: uuid("policy_id").references(() => expensePolicies.id, { onDelete: "set null" }),
    departmentCode: text("department_code"),
    costCenterCode: text("cost_center_code"),
    claimDate: date("claim_date").notNull(),
    expensePeriodStart: date("expense_period_start"),
    expensePeriodEnd: date("expense_period_end"),
    businessPurpose: text("business_purpose").notNull(),
    description: text("description"),
    currencyCode: text("currency_code").notNull().default("USD"),
    claimedTotalAmount: numeric("claimed_total_amount", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    approvedTotalAmount: numeric("approved_total_amount", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    rejectedTotalAmount: numeric("rejected_total_amount", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    recoverableTaxTotal: numeric("recoverable_tax_total", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    nonRecoverableTaxTotal: numeric("non_recoverable_tax_total", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    settledViaAdvanceAmount: numeric("settled_via_advance_amount", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    reimbursedAmount: numeric("reimbursed_amount", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    reimbursableBalance: numeric("reimbursable_balance", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    status: text("status").notNull().default("DRAFT"),
    hasDuplicateWarning: boolean("has_duplicate_warning").notNull().default(false),
    policyWarnings: jsonb("policy_warnings").$type<string[]>().notNull().default([]),
    policyExceptionReason: text("policy_exception_reason"),
    rejectionReason: text("rejection_reason"),
    budgetOverrideReason: text("budget_override_reason"),
    journalEntryId: uuid("journal_entry_id").references(() => journalEntries.id, {
      onDelete: "restrict",
    }),
    reversalJournalEntryId: uuid("reversal_journal_entry_id").references(() => journalEntries.id, {
      onDelete: "restrict",
    }),
    submittedAt: timestamp("submitted_at"),
    managerApprovedByUserId: text("manager_approved_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    financeApprovedByUserId: text("finance_approved_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    postedByUserId: text("posted_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    postedAt: timestamp("posted_at"),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("expense_claims_company_num_uidx").on(t.companyId, t.claimNumber),
    index("expense_claims_company_emp_idx").on(t.companyId, t.employeeProfileId),
    index("expense_claims_company_status_idx").on(t.companyId, t.status),
    index("expense_claims_company_date_idx").on(t.companyId, t.claimDate),
  ]
);

export const expenseClaimLines = pgTable(
  "expense_claim_lines",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    claimId: uuid("claim_id")
      .notNull()
      .references(() => expenseClaims.id, { onDelete: "cascade" }),
    lineNumber: integer("line_number").notNull(),
    expenseDate: date("expense_date").notNull(),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => expenseCategories.id, { onDelete: "restrict" }),
    expenseAccountId: uuid("expense_account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "restrict" }),
    lineType: text("line_type").notNull().default("STANDARD"), // STANDARD | MILEAGE | PER_DIEM
    merchantName: text("merchant_name"),
    description: text("description").notNull(),
    paymentMethod: text("payment_method").notNull().default("PERSONAL_CARD"),
    costCenterCode: text("cost_center_code"),
    amountBeforeTax: numeric("amount_before_tax", { precision: 19, scale: 4 }).notNull(),
    taxCodeId: uuid("tax_code_id").references(() => taxCodes.id, { onDelete: "set null" }),
    taxTreatment: text("tax_treatment").notNull().default("EXCLUSIVE"),
    taxRatePercent: numeric("tax_rate_percent", { precision: 7, scale: 4 })
      .notNull()
      .default("0.0000"),
    taxableAmount: numeric("taxable_amount", { precision: 19, scale: 4 }).notNull(),
    taxAmount: numeric("tax_amount", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    recoverableTaxAmount: numeric("recoverable_tax_amount", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    nonRecoverableTaxAmount: numeric("non_recoverable_tax_amount", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    totalAmount: numeric("total_amount", { precision: 19, scale: 4 }).notNull(),
    approvedAmount: numeric("approved_amount", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    rejectedAmount: numeric("rejected_amount", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    lineStatus: text("line_status").notNull().default("PENDING"),
    mileageStartLocation: text("mileage_start_location"),
    mileageEndLocation: text("mileage_end_location"),
    mileageDistance: numeric("mileage_distance", { precision: 19, scale: 4 }),
    mileageRateSnapshot: numeric("mileage_rate_snapshot", { precision: 19, scale: 4 }),
    perDiemStartDate: date("per_diem_start_date"),
    perDiemEndDate: date("per_diem_end_date"),
    perDiemDays: numeric("per_diem_days", { precision: 10, scale: 2 }),
    perDiemRateSnapshot: numeric("per_diem_rate_snapshot", { precision: 19, scale: 4 }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("expense_claim_lines_claim_idx").on(t.claimId)]
);

export const expenseClaimApprovals = pgTable(
  "expense_claim_approvals",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    claimId: uuid("claim_id")
      .notNull()
      .references(() => expenseClaims.id, { onDelete: "cascade" }),
    stage: text("stage").notNull(),
    decision: text("decision").notNull(),
    actorUserId: text("actor_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    comments: text("comments"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("expense_claim_approvals_claim_idx").on(t.claimId)]
);

export const expenseReceipts = pgTable(
  "expense_receipts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    claimId: uuid("claim_id")
      .notNull()
      .references(() => expenseClaims.id, { onDelete: "cascade" }),
    claimLineId: uuid("claim_line_id").references(() => expenseClaimLines.id, {
      onDelete: "set null",
    }),
    employeeProfileId: uuid("employee_profile_id")
      .notNull()
      .references(() => employeeExpenseProfiles.id, { onDelete: "restrict" }),
    documentCategory: text("document_category").notNull().default("RECEIPT"),
    fileName: text("file_name").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    storageObjectKey: text("storage_object_key").notNull(),
    contentFingerprint: text("content_fingerprint"),
    isDuplicateFingerprint: boolean("is_duplicate_fingerprint").notNull().default(false),
    retentionUntilDate: date("retention_until_date"),
    uploadedByUserId: text("uploaded_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("expense_receipts_claim_idx").on(t.claimId),
    index("expense_receipts_company_fp_idx").on(t.companyId, t.contentFingerprint),
  ]
);

export const employeeAdvances = pgTable(
  "employee_advances",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    advanceNumber: text("advance_number").notNull(),
    employeeProfileId: uuid("employee_profile_id")
      .notNull()
      .references(() => employeeExpenseProfiles.id, { onDelete: "restrict" }),
    requestDate: date("request_date").notNull(),
    expectedSettlementDate: date("expected_settlement_date"),
    businessPurpose: text("business_purpose").notNull(),
    currencyCode: text("currency_code").notNull().default("USD"),
    requestedAmount: numeric("requested_amount", { precision: 19, scale: 4 }).notNull(),
    approvedAmount: numeric("approved_amount", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    disbursedAmount: numeric("disbursed_amount", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    settledAmount: numeric("settled_amount", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    returnedAmount: numeric("returned_amount", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    outstandingBalance: numeric("outstanding_balance", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    cashBankAccountId: uuid("cash_bank_account_id").references(() => accounts.id, {
      onDelete: "restrict",
    }),
    disbursementDate: date("disbursement_date"),
    paymentReference: text("payment_reference"),
    status: text("status").notNull().default("DRAFT"),
    rejectionReason: text("rejection_reason"),
    journalEntryId: uuid("journal_entry_id").references(() => journalEntries.id, {
      onDelete: "restrict",
    }),
    reversalJournalEntryId: uuid("reversal_journal_entry_id").references(() => journalEntries.id, {
      onDelete: "restrict",
    }),
    approvedByUserId: text("approved_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    disbursedByUserId: text("disbursed_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    idempotencyKey: text("idempotency_key"),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("employee_advances_company_num_uidx").on(t.companyId, t.advanceNumber),
    uniqueIndex("employee_advances_company_idem_uidx").on(t.companyId, t.idempotencyKey),
    index("employee_advances_company_emp_idx").on(t.companyId, t.employeeProfileId),
    index("employee_advances_company_status_idx").on(t.companyId, t.status),
  ]
);

export const employeeAdvanceSettlements = pgTable(
  "employee_advance_settlements",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    advanceId: uuid("advance_id")
      .notNull()
      .references(() => employeeAdvances.id, { onDelete: "restrict" }),
    claimId: uuid("claim_id").references(() => expenseClaims.id, { onDelete: "restrict" }),
    settlementType: text("settlement_type").notNull(), // CLAIM_SETTLEMENT | CASH_RETURN
    settlementDate: date("settlement_date").notNull(),
    amount: numeric("amount", { precision: 19, scale: 4 }).notNull(),
    cashBankAccountId: uuid("cash_bank_account_id").references(() => accounts.id, {
      onDelete: "restrict",
    }),
    journalEntryId: uuid("journal_entry_id").references(() => journalEntries.id, {
      onDelete: "restrict",
    }),
    notes: text("notes"),
    idempotencyKey: text("idempotency_key").notNull(),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("employee_adv_settlements_company_idem_uidx").on(
      t.companyId,
      t.idempotencyKey
    ),
    index("employee_adv_settlements_adv_idx").on(t.advanceId),
  ]
);

export const expenseReimbursements = pgTable(
  "expense_reimbursements",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    reimbursementNumber: text("reimbursement_number").notNull(),
    employeeProfileId: uuid("employee_profile_id")
      .notNull()
      .references(() => employeeExpenseProfiles.id, { onDelete: "restrict" }),
    paymentDate: date("payment_date").notNull(),
    paymentMethod: text("payment_method").notNull().default("BANK_TRANSFER"),
    cashBankAccountId: uuid("cash_bank_account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "restrict" }),
    currencyCode: text("currency_code").notNull().default("USD"),
    totalAmount: numeric("total_amount", { precision: 19, scale: 4 }).notNull(),
    paymentReference: text("payment_reference"),
    notes: text("notes"),
    status: text("status").notNull().default("POSTED"), // POSTED | REVERSED
    journalEntryId: uuid("journal_entry_id").references(() => journalEntries.id, {
      onDelete: "restrict",
    }),
    reversalJournalEntryId: uuid("reversal_journal_entry_id").references(() => journalEntries.id, {
      onDelete: "restrict",
    }),
    reversalReason: text("reversal_reason"),
    idempotencyKey: text("idempotency_key").notNull(),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("expense_reimbursements_company_num_uidx").on(
      t.companyId,
      t.reimbursementNumber
    ),
    uniqueIndex("expense_reimbursements_company_idem_uidx").on(t.companyId, t.idempotencyKey),
    index("expense_reimbursements_company_emp_idx").on(t.companyId, t.employeeProfileId),
  ]
);

export const expenseReimbursementAllocations = pgTable(
  "expense_reimbursement_allocations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    reimbursementId: uuid("reimbursement_id")
      .notNull()
      .references(() => expenseReimbursements.id, { onDelete: "cascade" }),
    claimId: uuid("claim_id")
      .notNull()
      .references(() => expenseClaims.id, { onDelete: "restrict" }),
    allocatedAmount: numeric("allocated_amount", { precision: 19, scale: 4 }).notNull(),
    status: text("status").notNull().default("ACTIVE"), // ACTIVE | REVERSED
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("expense_reimb_alloc_reimb_idx").on(t.reimbursementId),
    index("expense_reimb_alloc_claim_idx").on(t.claimId),
  ]
);
