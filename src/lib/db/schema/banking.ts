import {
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
import { accounts, journalEntries, journalLines } from "./accounting";
import { user } from "./auth";
import { companies } from "./tenancy";

export const BANK_ACCOUNT_TYPES = ["CHECKING", "SAVINGS", "CASH", "CREDIT_CARD", "OTHER"] as const;
export type BankAccountType = (typeof BANK_ACCOUNT_TYPES)[number];

export const BANK_ACCOUNT_STATUSES = ["ACTIVE", "INACTIVE"] as const;
export type BankAccountStatus = (typeof BANK_ACCOUNT_STATUSES)[number];

export const BANK_TX_SOURCES = ["CSV_IMPORT", "MANUAL"] as const;
export type BankTxSource = (typeof BANK_TX_SOURCES)[number];

export const BANK_TX_MATCH_STATUSES = [
  "UNMATCHED",
  "SUGGESTED",
  "MATCHED",
  "EXCLUDED",
  "NEEDS_REVIEW",
] as const;
export type BankTxMatchStatus = (typeof BANK_TX_MATCH_STATUSES)[number];

export const BANK_TX_RECON_STATUSES = ["UNRECONCILED", "RECONCILED"] as const;
export type BankTxReconStatus = (typeof BANK_TX_RECON_STATUSES)[number];

export const BANK_RECON_SESSION_STATUSES = ["DRAFT", "IN_PROGRESS", "RECONCILED", "REOPENED"] as const;
export type BankReconSessionStatus = (typeof BANK_RECON_SESSION_STATUSES)[number];

export const BANK_TRANSFER_STATUSES = ["POSTED", "REVERSED"] as const;
export type BankTransferStatus = (typeof BANK_TRANSFER_STATUSES)[number];

export const bankAccounts = pgTable(
  "bank_accounts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    linkedAccountId: uuid("linked_account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "restrict" }),
    accountName: text("account_name").notNull(),
    bankName: text("bank_name").notNull(),
    accountHolderName: text("account_holder_name"),
    accountNumberMasked: text("account_number_masked"),
    accountNumberLast4: text("account_number_last4"),
    branchName: text("branch_name"),
    routingNumberMasked: text("routing_number_masked"),
    accountType: text("account_type").notNull().default("CHECKING"),
    currencyCode: text("currency_code").notNull().default("USD"),
    openingBalance: numeric("opening_balance", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    openingBalanceDate: date("opening_balance_date"),
    status: text("status").notNull().default("ACTIVE"),
    notes: text("notes"),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("bank_accounts_company_linked_acc_idx").on(t.companyId, t.linkedAccountId),
    index("bank_accounts_company_status_idx").on(t.companyId, t.status),
  ]
);

export const bankStatementImports = pgTable(
  "bank_statement_imports",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    bankAccountId: uuid("bank_account_id")
      .notNull()
      .references(() => bankAccounts.id, { onDelete: "restrict" }),
    fileName: text("file_name").notNull(),
    fileSizeBytes: integer("file_size_bytes").notNull().default(0),
    status: text("status").notNull().default("IMPORTED"), // PREVIEW | IMPORTED | FAILED
    totalRows: integer("total_rows").notNull().default(0),
    importedRows: integer("imported_rows").notNull().default(0),
    duplicateRows: integer("duplicate_rows").notNull().default(0),
    errorRows: integer("error_rows").notNull().default(0),
    columnMapping: jsonb("column_mapping").$type<Record<string, unknown>>(),
    errorSummary: jsonb("error_summary").$type<Array<{ row: number; message: string }>>(),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("bank_statement_imports_company_bank_idx").on(t.companyId, t.bankAccountId)]
);

export const bankReconciliations = pgTable(
  "bank_reconciliations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    bankAccountId: uuid("bank_account_id")
      .notNull()
      .references(() => bankAccounts.id, { onDelete: "restrict" }),
    statementStartDate: date("statement_start_date").notNull(),
    statementEndDate: date("statement_end_date").notNull(),
    statementOpeningBalance: numeric("statement_opening_balance", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    statementClosingBalance: numeric("statement_closing_balance", { precision: 19, scale: 4 }).notNull(),
    bookOpeningBalance: numeric("book_opening_balance", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    bookClosingBalance: numeric("book_closing_balance", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    reconciliationDifference: numeric("reconciliation_difference", { precision: 19, scale: 4 })
      .notNull()
      .default("0.0000"),
    status: text("status").notNull().default("IN_PROGRESS"),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    completedByUserId: text("completed_by_user_id").references(() => user.id, { onDelete: "set null" }),
    completedAt: timestamp("completed_at"),
    reopenedByUserId: text("reopened_by_user_id").references(() => user.id, { onDelete: "set null" }),
    reopenedAt: timestamp("reopened_at"),
    reopenedReason: text("reopened_reason"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    index("bank_reconciliations_company_bank_idx").on(t.companyId, t.bankAccountId),
    index("bank_reconciliations_status_idx").on(t.companyId, t.status),
  ]
);

export const bankStatementTransactions = pgTable(
  "bank_statement_transactions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    bankAccountId: uuid("bank_account_id")
      .notNull()
      .references(() => bankAccounts.id, { onDelete: "restrict" }),
    importBatchId: uuid("import_batch_id").references(() => bankStatementImports.id, {
      onDelete: "set null",
    }),
    transactionDate: date("transaction_date").notNull(),
    valueDate: date("value_date"),
    transactionType: text("transaction_type").notNull().default("DEPOSIT"),
    reference: text("reference"),
    description: text("description").notNull(),
    counterparty: text("counterparty"),
    debitAmount: numeric("debit_amount", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    creditAmount: numeric("credit_amount", { precision: 19, scale: 4 }).notNull().default("0.0000"),
    signedAmount: numeric("signed_amount", { precision: 19, scale: 4 }).notNull(),
    currencyCode: text("currency_code").notNull().default("USD"),
    source: text("source").notNull().default("CSV_IMPORT"),
    externalTransactionId: text("external_transaction_id"),
    duplicateFingerprint: text("duplicate_fingerprint").notNull(),
    matchingStatus: text("matching_status").notNull().default("UNMATCHED"),
    reconciliationStatus: text("reconciliation_status").notNull().default("UNRECONCILED"),
    reconciliationId: uuid("reconciliation_id").references(() => bankReconciliations.id, {
      onDelete: "set null",
    }),
    linkedJournalEntryId: uuid("linked_journal_entry_id").references(() => journalEntries.id, {
      onDelete: "set null",
    }),
    notes: text("notes"),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("bank_stmt_tx_external_id_idx").on(t.companyId, t.bankAccountId, t.externalTransactionId),
    index("bank_stmt_tx_company_bank_date_idx").on(t.companyId, t.bankAccountId, t.transactionDate),
    index("bank_stmt_tx_fingerprint_idx").on(t.companyId, t.bankAccountId, t.duplicateFingerprint),
    index("bank_stmt_tx_match_status_idx").on(t.companyId, t.bankAccountId, t.matchingStatus),
  ]
);

export const bankTransactionMatches = pgTable(
  "bank_transaction_matches",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    bankAccountId: uuid("bank_account_id")
      .notNull()
      .references(() => bankAccounts.id, { onDelete: "restrict" }),
    statementTransactionId: uuid("statement_transaction_id")
      .notNull()
      .references(() => bankStatementTransactions.id, { onDelete: "restrict" }),
    journalEntryId: uuid("journal_entry_id")
      .notNull()
      .references(() => journalEntries.id, { onDelete: "restrict" }),
    journalLineId: uuid("journal_line_id")
      .notNull()
      .references(() => journalLines.id, { onDelete: "restrict" }),
    matchType: text("match_type").notNull().default("EXISTING_LEDGER"), // EXISTING_LEDGER | NEW_POSTING
    matchReason: text("match_reason"),
    matchedAmount: numeric("matched_amount", { precision: 19, scale: 4 }).notNull(),
    status: text("status").notNull().default("ACTIVE"), // ACTIVE | UNMATCHED
    matchedByUserId: text("matched_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    matchedAt: timestamp("matched_at").defaultNow().notNull(),
    unmatchedByUserId: text("unmatched_by_user_id").references(() => user.id, { onDelete: "set null" }),
    unmatchedAt: timestamp("unmatched_at"),
    unmatchedReason: text("unmatched_reason"),
  },
  (t) => [
    index("bank_tx_matches_stmt_idx").on(t.statementTransactionId),
    index("bank_tx_matches_jline_idx").on(t.journalLineId),
    index("bank_tx_matches_company_status_idx").on(t.companyId, t.status),
  ]
);

export const bankTransfers = pgTable(
  "bank_transfers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    sourceBankAccountId: uuid("source_bank_account_id")
      .notNull()
      .references(() => bankAccounts.id, { onDelete: "restrict" }),
    destinationBankAccountId: uuid("destination_bank_account_id")
      .notNull()
      .references(() => bankAccounts.id, { onDelete: "restrict" }),
    transferDate: date("transfer_date").notNull(),
    amount: numeric("amount", { precision: 19, scale: 4 }).notNull(),
    currencyCode: text("currency_code").notNull().default("USD"),
    reference: text("reference"),
    description: text("description").notNull(),
    notes: text("notes"),
    status: text("status").notNull().default("POSTED"),
    journalEntryId: uuid("journal_entry_id").references(() => journalEntries.id, { onDelete: "restrict" }),
    reversalJournalEntryId: uuid("reversal_journal_entry_id").references(() => journalEntries.id, {
      onDelete: "restrict",
    }),
    idempotencyKey: text("idempotency_key"),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("bank_transfers_company_idempotency_idx").on(t.companyId, t.idempotencyKey),
    index("bank_transfers_company_date_idx").on(t.companyId, t.transferDate),
  ]
);
