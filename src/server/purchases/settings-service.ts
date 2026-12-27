import "server-only";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { accounts, purchaseSettings, purchaseTaxRates } from "@/lib/db/schema";
import { ConflictError, ValidationError } from "@/lib/errors";
import { recordAuditEvent } from "@/server/audit/service";
import type { DbTransaction } from "@/server/transactions/with-transaction";
import { withTransaction } from "@/server/transactions/with-transaction";

export async function getOrInitPurchaseSettings(companyId: string, tx?: DbTransaction) {
  const executor = tx ?? getDb();
  const [existing] = await executor
    .select()
    .from(purchaseSettings)
    .where(eq(purchaseSettings.companyId, companyId));

  if (existing) return existing;

  const [created] = await executor
    .insert(purchaseSettings)
    .values({ companyId })
    .returning();
  return created;
}

export async function updatePurchaseSettings(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  defaultApAccountId?: string | null;
  defaultExpenseAccountId?: string | null;
  defaultInputTaxAccountId?: string | null;
  defaultPaymentTermsDays?: number;
  billPrefix?: string;
  supplierCreditNotePrefix?: string;
  paymentPrefix?: string;
  receiptPrefix?: string;
  defaultCurrency?: string;
  defaultTaxTreatment?: string;
  defaultFooter?: string | null;
}) {
  return withTransaction(async (tx) => {
    const accountIds = [
      params.defaultApAccountId,
      params.defaultExpenseAccountId,
      params.defaultInputTaxAccountId,
    ].filter((x): x is string => Boolean(x));

    if (accountIds.length > 0) {
      const uniqueIds = Array.from(new Set(accountIds));
      const rows = await tx
        .select({ id: accounts.id })
        .from(accounts)
        .where(and(eq(accounts.companyId, params.companyId), inArray(accounts.id, uniqueIds)));
      if (rows.length !== uniqueIds.length) {
        throw new ValidationError("One or more purchase settings account references do not belong to this company.");
      }
    }

    const current = await getOrInitPurchaseSettings(params.companyId, tx);
    const [updated] = await tx
      .update(purchaseSettings)
      .set({
        ...(params.defaultApAccountId !== undefined ? { defaultApAccountId: params.defaultApAccountId } : {}),
        ...(params.defaultExpenseAccountId !== undefined
          ? { defaultExpenseAccountId: params.defaultExpenseAccountId }
          : {}),
        ...(params.defaultInputTaxAccountId !== undefined
          ? { defaultInputTaxAccountId: params.defaultInputTaxAccountId }
          : {}),
        ...(params.defaultPaymentTermsDays !== undefined
          ? { defaultPaymentTermsDays: params.defaultPaymentTermsDays }
          : {}),
        ...(params.billPrefix ? { billPrefix: params.billPrefix.trim() } : {}),
        ...(params.supplierCreditNotePrefix
          ? { supplierCreditNotePrefix: params.supplierCreditNotePrefix.trim() }
          : {}),
        ...(params.paymentPrefix ? { paymentPrefix: params.paymentPrefix.trim() } : {}),
        ...(params.receiptPrefix ? { receiptPrefix: params.receiptPrefix.trim() } : {}),
        ...(params.defaultCurrency ? { defaultCurrency: params.defaultCurrency.toUpperCase() } : {}),
        ...(params.defaultTaxTreatment ? { defaultTaxTreatment: params.defaultTaxTreatment } : {}),
        ...(params.defaultFooter !== undefined ? { defaultFooter: params.defaultFooter } : {}),
        updatedByUserId: params.actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(purchaseSettings.id, current.id))
      .returning();

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "purchase_settings.updated",
        targetType: "purchase_settings",
        targetId: updated.id,
      },
      tx
    );

    return updated;
  });
}

/**
 * Atomic, row-locked sequential numbering for Supplier Bills, Supplier Credit Notes,
 * Supplier Payments, and Customer Receipts. Zero MAX(number)+1 race conditions.
 */
export async function allocateNextPurchaseDocumentNumber(
  tx: DbTransaction,
  companyId: string,
  kind: "BILL" | "SUPPLIER_CREDIT_NOTE" | "SUPPLIER_PAYMENT" | "CUSTOMER_RECEIPT"
): Promise<string> {
  await getOrInitPurchaseSettings(companyId, tx);

  if (kind === "BILL") {
    const [row] = await tx
      .update(purchaseSettings)
      .set({
        nextBillNumber: sql`${purchaseSettings.nextBillNumber} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(purchaseSettings.companyId, companyId))
      .returning({
        prefix: purchaseSettings.billPrefix,
        allocated: sql<number>`${purchaseSettings.nextBillNumber} - 1`,
      });
    return `${row.prefix}${String(row.allocated).padStart(4, "0")}`;
  }

  if (kind === "SUPPLIER_CREDIT_NOTE") {
    const [row] = await tx
      .update(purchaseSettings)
      .set({
        nextSupplierCreditNoteNumber: sql`${purchaseSettings.nextSupplierCreditNoteNumber} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(purchaseSettings.companyId, companyId))
      .returning({
        prefix: purchaseSettings.supplierCreditNotePrefix,
        allocated: sql<number>`${purchaseSettings.nextSupplierCreditNoteNumber} - 1`,
      });
    return `${row.prefix}${String(row.allocated).padStart(4, "0")}`;
  }

  if (kind === "SUPPLIER_PAYMENT") {
    const [row] = await tx
      .update(purchaseSettings)
      .set({
        nextPaymentNumber: sql`${purchaseSettings.nextPaymentNumber} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(purchaseSettings.companyId, companyId))
      .returning({
        prefix: purchaseSettings.paymentPrefix,
        allocated: sql<number>`${purchaseSettings.nextPaymentNumber} - 1`,
      });
    return `${row.prefix}${String(row.allocated).padStart(4, "0")}`;
  }

  const [row] = await tx
    .update(purchaseSettings)
    .set({
      nextReceiptNumber: sql`${purchaseSettings.nextReceiptNumber} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(purchaseSettings.companyId, companyId))
    .returning({
      prefix: purchaseSettings.receiptPrefix,
      allocated: sql<number>`${purchaseSettings.nextReceiptNumber} - 1`,
    });
  return `${row.prefix}${String(row.allocated).padStart(4, "0")}`;
}

export async function listPurchaseTaxRates(companyId: string) {
  return getDb()
    .select()
    .from(purchaseTaxRates)
    .where(eq(purchaseTaxRates.companyId, companyId))
    .orderBy(asc(purchaseTaxRates.code));
}

export async function createPurchaseTaxRate(params: {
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
    if (!acc) throw new ValidationError("Input tax account does not belong to this company.");

    const existing = await tx
      .select({ id: purchaseTaxRates.id })
      .from(purchaseTaxRates)
      .where(and(eq(purchaseTaxRates.companyId, params.companyId), eq(purchaseTaxRates.code, params.code.trim())));
    if (existing.length > 0) {
      throw new ConflictError(`Purchase tax rate code '${params.code}' already exists in this company.`);
    }

    const [created] = await tx
      .insert(purchaseTaxRates)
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
        eventType: "purchase_tax_rate.created",
        targetType: "purchase_tax_rate",
        targetId: created.id,
        metadata: { code: created.code, ratePercent: created.ratePercent },
      },
      tx
    );

    return created;
  });
}
