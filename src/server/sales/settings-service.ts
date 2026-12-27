import "server-only";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { accounts, salesSettings, salesTaxRates } from "@/lib/db/schema";
import { ConflictError, ValidationError } from "@/lib/errors";
import { recordAuditEvent } from "@/server/audit/service";
import type { DbTransaction } from "@/server/transactions/with-transaction";
import { withTransaction } from "@/server/transactions/with-transaction";

export async function getOrInitSalesSettings(companyId: string, tx?: DbTransaction) {
  const executor = tx ?? getDb();
  const [existing] = await executor
    .select()
    .from(salesSettings)
    .where(eq(salesSettings.companyId, companyId));

  if (existing) return existing;

  const [created] = await executor
    .insert(salesSettings)
    .values({ companyId })
    .returning();
  return created;
}

export async function updateSalesSettings(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  defaultSalesAccountId?: string | null;
  defaultArAccountId?: string | null;
  defaultTaxPayableAccountId?: string | null;
  defaultPaymentTermsDays?: number;
  invoicePrefix?: string;
  estimatePrefix?: string;
  creditNotePrefix?: string;
  defaultCurrency?: string;
  defaultFooter?: string | null;
  defaultTemplate?: string;
}) {
  return withTransaction(async (tx) => {
    const accountIds = [
      params.defaultSalesAccountId,
      params.defaultArAccountId,
      params.defaultTaxPayableAccountId,
    ].filter((x): x is string => Boolean(x));

    if (accountIds.length > 0) {
      const uniqueIds = Array.from(new Set(accountIds));
      const rows = await tx
        .select({ id: accounts.id })
        .from(accounts)
        .where(and(eq(accounts.companyId, params.companyId), inArray(accounts.id, uniqueIds)));
      if (rows.length !== uniqueIds.length) {
        throw new ValidationError("One or more sales settings account references do not belong to this company.");
      }
    }

    const current = await getOrInitSalesSettings(params.companyId, tx);
    const [updated] = await tx
      .update(salesSettings)
      .set({
        ...(params.defaultSalesAccountId !== undefined
          ? { defaultSalesAccountId: params.defaultSalesAccountId }
          : {}),
        ...(params.defaultArAccountId !== undefined
          ? { defaultArAccountId: params.defaultArAccountId }
          : {}),
        ...(params.defaultTaxPayableAccountId !== undefined
          ? { defaultTaxPayableAccountId: params.defaultTaxPayableAccountId }
          : {}),
        ...(params.defaultPaymentTermsDays !== undefined
          ? { defaultPaymentTermsDays: params.defaultPaymentTermsDays }
          : {}),
        ...(params.invoicePrefix ? { invoicePrefix: params.invoicePrefix.trim() } : {}),
        ...(params.estimatePrefix ? { estimatePrefix: params.estimatePrefix.trim() } : {}),
        ...(params.creditNotePrefix ? { creditNotePrefix: params.creditNotePrefix.trim() } : {}),
        ...(params.defaultCurrency ? { defaultCurrency: params.defaultCurrency.toUpperCase() } : {}),
        ...(params.defaultFooter !== undefined ? { defaultFooter: params.defaultFooter } : {}),
        ...(params.defaultTemplate ? { defaultTemplate: params.defaultTemplate } : {}),
        updatedByUserId: params.actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(salesSettings.id, current.id))
      .returning();

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "sales_settings.updated",
        targetType: "sales_settings",
        targetId: updated.id,
      },
      tx
    );

    return updated;
  });
}

/**
 * Atomic, row-locked sequential document numbering.
 * Avoids MAX(number)+1 race conditions by incrementing the sequence column in-place inside the active transaction.
 */
export async function allocateNextDocumentNumber(
  tx: DbTransaction,
  companyId: string,
  kind: "INVOICE" | "ESTIMATE" | "CREDIT_NOTE"
): Promise<string> {
  await getOrInitSalesSettings(companyId, tx);

  if (kind === "INVOICE") {
    const [row] = await tx
      .update(salesSettings)
      .set({
        nextInvoiceNumber: sql`${salesSettings.nextInvoiceNumber} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(salesSettings.companyId, companyId))
      .returning({
        prefix: salesSettings.invoicePrefix,
        allocated: sql<number>`${salesSettings.nextInvoiceNumber} - 1`,
      });
    return `${row.prefix}${String(row.allocated).padStart(4, "0")}`;
  }

  if (kind === "ESTIMATE") {
    const [row] = await tx
      .update(salesSettings)
      .set({
        nextEstimateNumber: sql`${salesSettings.nextEstimateNumber} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(salesSettings.companyId, companyId))
      .returning({
        prefix: salesSettings.estimatePrefix,
        allocated: sql<number>`${salesSettings.nextEstimateNumber} - 1`,
      });
    return `${row.prefix}${String(row.allocated).padStart(4, "0")}`;
  }

  const [row] = await tx
    .update(salesSettings)
    .set({
      nextCreditNoteNumber: sql`${salesSettings.nextCreditNoteNumber} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(salesSettings.companyId, companyId))
    .returning({
      prefix: salesSettings.creditNotePrefix,
      allocated: sql<number>`${salesSettings.nextCreditNoteNumber} - 1`,
    });
  return `${row.prefix}${String(row.allocated).padStart(4, "0")}`;
}

export async function listSalesTaxRates(companyId: string) {
  return getDb()
    .select()
    .from(salesTaxRates)
    .where(eq(salesTaxRates.companyId, companyId))
    .orderBy(asc(salesTaxRates.code));
}

export async function createSalesTaxRate(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  code: string;
  name: string;
  ratePercent: string;
  taxAccountId: string;
}) {
  return withTransaction(async (tx) => {
    const [acc] = await tx
      .select({ id: accounts.id })
      .from(accounts)
      .where(and(eq(accounts.id, params.taxAccountId), eq(accounts.companyId, params.companyId)));
    if (!acc) throw new ValidationError("Tax account does not belong to this company.");

    const existing = await tx
      .select({ id: salesTaxRates.id })
      .from(salesTaxRates)
      .where(and(eq(salesTaxRates.companyId, params.companyId), eq(salesTaxRates.code, params.code.trim())));
    if (existing.length > 0) {
      throw new ConflictError(`Tax rate code '${params.code}' already exists in this company.`);
    }

    const [created] = await tx
      .insert(salesTaxRates)
      .values({
        companyId: params.companyId,
        code: params.code.trim(),
        name: params.name.trim(),
        ratePercent: params.ratePercent,
        taxAccountId: params.taxAccountId,
        isActive: true,
      })
      .returning();

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "sales_tax_rate.created",
        targetType: "sales_tax_rate",
        targetId: created.id,
        metadata: { code: created.code, ratePercent: created.ratePercent },
      },
      tx
    );

    return created;
  });
}
