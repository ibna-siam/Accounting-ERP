import "server-only";
import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  bankAccounts,
  bankStatementImports,
  bankStatementTransactions,
} from "@/lib/db/schema";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { recordAuditEvent } from "@/server/audit/service";
import { withTransaction } from "@/server/transactions/with-transaction";
import { parseBankStatementCsv, type CsvColumnMapping } from "./csv-parser";

const MAX_CSV_BYTES = 5 * 1024 * 1024; // 5 MB

export async function listStatementImports(companyId: string, bankAccountId?: string) {
  const db = getDb();
  const rows = await db
    .select()
    .from(bankStatementImports)
    .where(eq(bankStatementImports.companyId, companyId))
    .orderBy(desc(bankStatementImports.createdAt));

  return bankAccountId ? rows.filter((r) => r.bankAccountId === bankAccountId) : rows;
}

export async function listStatementTransactions(params: {
  companyId: string;
  bankAccountId?: string;
  matchingStatus?: string;
}) {
  const db = getDb();
  const rows = await db
    .select()
    .from(bankStatementTransactions)
    .where(eq(bankStatementTransactions.companyId, params.companyId))
    .orderBy(desc(bankStatementTransactions.transactionDate), desc(bankStatementTransactions.createdAt))
    .limit(200);

  return rows.filter((r) => {
    if (params.bankAccountId && r.bankAccountId !== params.bankAccountId) return false;
    if (params.matchingStatus && r.matchingStatus !== params.matchingStatus) return false;
    return true;
  });
}

export async function previewBankStatementCsv(params: {
  companyId: string;
  bankAccountId: string;
  csvText: string;
  mapping: CsvColumnMapping;
}) {
  if (Buffer.byteLength(params.csvText, "utf8") > MAX_CSV_BYTES) {
    throw new ValidationError("CSV file exceeds the 5 MB upload limit.");
  }

  const db = getDb();
  const [bankAcc] = await db
    .select()
    .from(bankAccounts)
    .where(and(eq(bankAccounts.id, params.bankAccountId), eq(bankAccounts.companyId, params.companyId)));
  if (!bankAcc) throw new NotFoundError("Bank account not found in this company.");

  const parsed = parseBankStatementCsv({
    csvText: params.csvText,
    bankAccountId: bankAcc.id,
    mapping: params.mapping,
  });

  // Check existing fingerprints and external IDs for deterministic duplicate detection
  const fingerprints = parsed.rows.map((r) => r.duplicateFingerprint);
  const extIds = parsed.rows.map((r) => r.externalTransactionId).filter((x): x is string => Boolean(x));

  const existingByFp =
    fingerprints.length > 0
      ? await db
          .select({ fp: bankStatementTransactions.duplicateFingerprint })
          .from(bankStatementTransactions)
          .where(
            and(
              eq(bankStatementTransactions.companyId, params.companyId),
              eq(bankStatementTransactions.bankAccountId, bankAcc.id),
              inArray(bankStatementTransactions.duplicateFingerprint, fingerprints)
            )
          )
      : [];

  const existingByExt =
    extIds.length > 0
      ? await db
          .select({ ext: bankStatementTransactions.externalTransactionId })
          .from(bankStatementTransactions)
          .where(
            and(
              eq(bankStatementTransactions.companyId, params.companyId),
              eq(bankStatementTransactions.bankAccountId, bankAcc.id),
              inArray(bankStatementTransactions.externalTransactionId, extIds)
            )
          )
      : [];

  const fpSet = new Set(existingByFp.map((e) => e.fp));
  const extSet = new Set(existingByExt.map((e) => e.ext));
  const seenInBatch = new Set<string>();

  const previewRows = parsed.rows.map((row) => {
    const isExternalIdDuplicate = Boolean(row.externalTransactionId && extSet.has(row.externalTransactionId));
    const isFingerprintDuplicate = fpSet.has(row.duplicateFingerprint) || seenInBatch.has(row.duplicateFingerprint);
    seenInBatch.add(row.duplicateFingerprint);
    return {
      ...row,
      isDuplicate: isExternalIdDuplicate || isFingerprintDuplicate,
      duplicateReason: isExternalIdDuplicate
        ? "Duplicate external transaction ID"
        : isFingerprintDuplicate
          ? "Matching date, amount, and description already exists"
          : null,
    };
  });

  return {
    headers: parsed.headers,
    totalRows: parsed.rows.length + parsed.errors.length,
    validRows: previewRows.filter((r) => !r.isDuplicate).length,
    duplicateRows: previewRows.filter((r) => r.isDuplicate).length,
    errorRows: parsed.errors.length,
    rows: previewRows,
    errors: parsed.errors,
  };
}

/**
 * Confirms CSV statement import into bank_statement_transactions.
 * Strictly NEVER creates General Ledger entries during import.
 */
export async function confirmBankStatementImport(params: {
  organizationId: string;
  companyId: string;
  bankAccountId: string;
  actorUserId: string;
  fileName: string;
  csvText: string;
  mapping: CsvColumnMapping;
  skipDuplicates?: boolean;
}) {
  const preview = await previewBankStatementCsv({
    companyId: params.companyId,
    bankAccountId: params.bankAccountId,
    csvText: params.csvText,
    mapping: params.mapping,
  });

  const db = getDb();
  const [bankAcc] = await db
    .select()
    .from(bankAccounts)
    .where(and(eq(bankAccounts.id, params.bankAccountId), eq(bankAccounts.companyId, params.companyId)));
  if (!bankAcc) throw new NotFoundError("Bank account not found.");

  const skipDupes = params.skipDuplicates ?? true;
  const rowsToInsert = preview.rows.filter((r) => {
    // External ID uniqueness is always enforced
    if (r.duplicateReason === "Duplicate external transaction ID") return false;
    if (skipDupes && r.isDuplicate) return false;
    return true;
  });

  return withTransaction(async (tx) => {
    const [batch] = await tx
      .insert(bankStatementImports)
      .values({
        companyId: params.companyId,
        bankAccountId: bankAcc.id,
        fileName: params.fileName.trim() || "statement.csv",
        fileSizeBytes: Buffer.byteLength(params.csvText, "utf8"),
        status: "IMPORTED",
        totalRows: preview.totalRows,
        importedRows: rowsToInsert.length,
        duplicateRows: preview.duplicateRows,
        errorRows: preview.errorRows,
        columnMapping: params.mapping as unknown as Record<string, unknown>,
        errorSummary: preview.errors,
        createdByUserId: params.actorUserId,
      })
      .returning();

    if (rowsToInsert.length > 0) {
      await tx.insert(bankStatementTransactions).values(
        rowsToInsert.map((r) => ({
          companyId: params.companyId,
          bankAccountId: bankAcc.id,
          importBatchId: batch.id,
          transactionDate: r.transactionDate,
          transactionType: r.transactionType,
          reference: r.reference,
          description: r.description,
          counterparty: r.counterparty,
          debitAmount: r.debitAmount,
          creditAmount: r.creditAmount,
          signedAmount: r.signedAmount,
          currencyCode: bankAcc.currencyCode,
          source: "CSV_IMPORT",
          externalTransactionId: r.externalTransactionId,
          duplicateFingerprint: r.duplicateFingerprint,
          matchingStatus: r.isDuplicate ? "NEEDS_REVIEW" : "UNMATCHED",
          reconciliationStatus: "UNRECONCILED",
          createdByUserId: params.actorUserId,
        }))
      );
    }

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "bank_statement.imported",
        targetType: "bank_statement_import",
        targetId: batch.id,
        metadata: {
          bankAccountId: bankAcc.id,
          fileName: batch.fileName,
          importedRows: batch.importedRows,
          duplicateRows: batch.duplicateRows,
          errorRows: batch.errorRows,
        },
      },
      tx
    );

    return { batch, errors: preview.errors };
  });
}
