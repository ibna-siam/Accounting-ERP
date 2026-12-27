import "server-only";
import { randomUUID } from "crypto";
import { and, asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  accounts,
  contacts,
  employeeExpenseProfiles,
  expenseCategories,
  expenseClaims,
  expensePolicies,
  expenseReceipts,
  expenseSettings,
  taxCodes,
  type ExpenseReceiptCategory,
  type MileageUnit,
  type TaxTreatment,
} from "@/lib/db/schema";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";
import {
  AuthorizationError,
  ConflictError,
  NotFoundError,
  ValidationError,
} from "@/lib/errors";
import {
  buildTenantObjectKey,
  createPresignedDownloadUrl,
  createPresignedUploadUrl,
  validateUploadMetadata,
} from "@/lib/storage";
import { recordAuditEvent } from "@/server/audit/service";
import type { DbTransaction } from "@/server/transactions/with-transaction";
import { maskSensitiveAccount } from "./engine";

export async function getOrInitExpenseSettings(companyId: string, tx?: DbTransaction) {
  const executor = tx ?? getDb();
  const [existing] = await executor
    .select()
    .from(expenseSettings)
    .where(eq(expenseSettings.companyId, companyId));
  if (existing) return existing;

  const [created] = await executor
    .insert(expenseSettings)
    .values({ companyId })
    .returning();
  return created;
}

export async function updateExpenseSettings(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  defaultReimbursementLiabilityAccountId?: string | null;
  defaultEmployeeAdvanceAccountId?: string | null;
  requireManagerReview?: boolean;
  requireFinanceReview?: boolean;
  financeReviewThreshold?: string | number;
  receiptRetentionYears?: number;
  allowSelfApproval?: boolean;
}) {
  const db = getDb();
  const current = await getOrInitExpenseSettings(params.companyId);

  if (params.defaultReimbursementLiabilityAccountId) {
    const [acc] = await db
      .select()
      .from(accounts)
      .where(
        and(
          eq(accounts.id, params.defaultReimbursementLiabilityAccountId),
          eq(accounts.companyId, params.companyId)
        )
      );
    if (!acc || acc.status !== "ACTIVE" || !acc.isPostable || acc.category !== "LIABILITY") {
      throw new ValidationError(
        "Default Employee Reimbursement Liability account must be an active, postable LIABILITY account in this company."
      );
    }
  }

  if (params.defaultEmployeeAdvanceAccountId) {
    const [acc] = await db
      .select()
      .from(accounts)
      .where(
        and(
          eq(accounts.id, params.defaultEmployeeAdvanceAccountId),
          eq(accounts.companyId, params.companyId)
        )
      );
    if (!acc || acc.status !== "ACTIVE" || !acc.isPostable || acc.category !== "ASSET") {
      throw new ValidationError(
        "Default Employee Advance account must be an active, postable ASSET account in this company."
      );
    }
  }

  const [updated] = await db
    .update(expenseSettings)
    .set({
      ...(params.defaultReimbursementLiabilityAccountId !== undefined
        ? { defaultReimbursementLiabilityAccountId: params.defaultReimbursementLiabilityAccountId }
        : {}),
      ...(params.defaultEmployeeAdvanceAccountId !== undefined
        ? { defaultEmployeeAdvanceAccountId: params.defaultEmployeeAdvanceAccountId }
        : {}),
      ...(params.requireManagerReview !== undefined
        ? { requireManagerReview: params.requireManagerReview }
        : {}),
      ...(params.requireFinanceReview !== undefined
        ? { requireFinanceReview: params.requireFinanceReview }
        : {}),
      ...(params.financeReviewThreshold !== undefined
        ? { financeReviewThreshold: toFixedMoney4(params.financeReviewThreshold) }
        : {}),
      ...(params.receiptRetentionYears !== undefined
        ? { receiptRetentionYears: params.receiptRetentionYears }
        : {}),
      ...(params.allowSelfApproval !== undefined
        ? { allowSelfApproval: params.allowSelfApproval }
        : {}),
      updatedAt: new Date(),
    })
    .where(eq(expenseSettings.id, current.id))
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "expenses.settings_updated",
    targetType: "expense_settings",
    targetId: updated.id,
  });

  return updated;
}

export async function allocateNextExpenseDocumentNumber(
  tx: DbTransaction,
  companyId: string,
  docType: "CLAIM" | "ADVANCE" | "REIMBURSEMENT"
): Promise<string> {
  const settings = await getOrInitExpenseSettings(companyId, tx);
  if (docType === "CLAIM") {
    const seq = settings.nextClaimNumber;
    await tx
      .update(expenseSettings)
      .set({ nextClaimNumber: seq + 1, updatedAt: new Date() })
      .where(eq(expenseSettings.id, settings.id));
    return `${settings.claimPrefix}${String(seq).padStart(4, "0")}`;
  }
  if (docType === "ADVANCE") {
    const seq = settings.nextAdvanceNumber;
    await tx
      .update(expenseSettings)
      .set({ nextAdvanceNumber: seq + 1, updatedAt: new Date() })
      .where(eq(expenseSettings.id, settings.id));
    return `${settings.advancePrefix}${String(seq).padStart(4, "0")}`;
  }
  const seq = settings.nextReimbursementNumber;
  await tx
    .update(expenseSettings)
    .set({ nextReimbursementNumber: seq + 1, updatedAt: new Date() })
    .where(eq(expenseSettings.id, settings.id));
  return `${settings.reimbursementPrefix}${String(seq).padStart(4, "0")}`;
}

export async function listEmployeeExpenseProfiles(companyId: string) {
  const rows = await getDb()
    .select()
    .from(employeeExpenseProfiles)
    .where(eq(employeeExpenseProfiles.companyId, companyId))
    .orderBy(asc(employeeExpenseProfiles.employeeNumber));

  return rows.map((r) => ({
    ...r,
    bankAccountNumber: undefined,
    maskedBankAccountNumber: maskSensitiveAccount(r.bankAccountNumber),
  }));
}

export async function getEmployeeProfileForUser(companyId: string, userId: string) {
  const [profile] = await getDb()
    .select()
    .from(employeeExpenseProfiles)
    .where(
      and(
        eq(employeeExpenseProfiles.companyId, companyId),
        eq(employeeExpenseProfiles.userId, userId)
      )
    );
  return profile ?? null;
}

export async function createEmployeeExpenseProfile(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  employeeNumber: string;
  userId?: string | null;
  contactId?: string | null;
  displayName: string;
  email?: string | null;
  jobTitle?: string | null;
  departmentCode?: string | null;
  costCenterCode?: string | null;
  managerUserId?: string | null;
  defaultCurrency?: string;
  bankName?: string | null;
  bankAccountNumber?: string | null;
}) {
  const db = getDb();
  const empNum = params.employeeNumber.trim().toUpperCase();

  const [dup] = await db
    .select()
    .from(employeeExpenseProfiles)
    .where(
      and(
        eq(employeeExpenseProfiles.companyId, params.companyId),
        eq(employeeExpenseProfiles.employeeNumber, empNum)
      )
    );
  if (dup) throw new ConflictError(`Employee profile ${empNum} already exists in this company.`);

  if (params.contactId) {
    const [c] = await db
      .select()
      .from(contacts)
      .where(and(eq(contacts.id, params.contactId), eq(contacts.companyId, params.companyId)));
    if (!c) throw new ValidationError("Linked contact does not belong to this company.");
  }

  const [created] = await db
    .insert(employeeExpenseProfiles)
    .values({
      companyId: params.companyId,
      employeeNumber: empNum,
      userId: params.userId ?? null,
      contactId: params.contactId ?? null,
      displayName: params.displayName.trim(),
      email: params.email?.trim() ?? null,
      jobTitle: params.jobTitle?.trim() ?? null,
      departmentCode: params.departmentCode?.trim() ?? null,
      costCenterCode: params.costCenterCode?.trim() ?? null,
      managerUserId: params.managerUserId ?? null,
      defaultCurrency: (params.defaultCurrency ?? "USD").toUpperCase(),
      bankName: params.bankName?.trim() ?? null,
      bankAccountNumber: params.bankAccountNumber?.trim() ?? null,
      status: "ACTIVE",
      createdByUserId: params.actorUserId,
    })
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "expenses.employee_profile_created",
    targetType: "employee_expense_profile",
    targetId: created.id,
    metadata: { employeeNumber: created.employeeNumber, hasUserLogin: Boolean(created.userId) },
  });

  return {
    ...created,
    bankAccountNumber: undefined,
    maskedBankAccountNumber: maskSensitiveAccount(created.bankAccountNumber),
  };
}

export async function toggleEmployeeProfileStatus(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  profileId: string;
  status: "ACTIVE" | "INACTIVE";
}) {
  const [existing] = await getDb()
    .select()
    .from(employeeExpenseProfiles)
    .where(
      and(
        eq(employeeExpenseProfiles.id, params.profileId),
        eq(employeeExpenseProfiles.companyId, params.companyId)
      )
    );
  if (!existing) throw new NotFoundError("Employee expense profile not found.");

  const [updated] = await getDb()
    .update(employeeExpenseProfiles)
    .set({ status: params.status, updatedAt: new Date() })
    .where(eq(employeeExpenseProfiles.id, existing.id))
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: `expenses.employee_profile_${params.status.toLowerCase()}`,
    targetType: "employee_expense_profile",
    targetId: updated.id,
  });

  return {
    ...updated,
    bankAccountNumber: undefined,
    maskedBankAccountNumber: maskSensitiveAccount(updated.bankAccountNumber),
  };
}

export async function listExpenseCategories(companyId: string) {
  return getDb()
    .select()
    .from(expenseCategories)
    .where(eq(expenseCategories.companyId, companyId))
    .orderBy(asc(expenseCategories.code));
}

export async function createExpenseCategory(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  code: string;
  name: string;
  description?: string | null;
  defaultExpenseAccountId: string;
  defaultTaxCodeId?: string | null;
  taxTreatment?: TaxTreatment;
  requiresReceipt?: boolean;
  requiresApproval?: boolean;
  maxClaimAmount?: string | number | null;
  enforceBudgetControl?: boolean;
}) {
  const db = getDb();
  const code = params.code.trim().toUpperCase();

  const [acc] = await db
    .select()
    .from(accounts)
    .where(
      and(
        eq(accounts.id, params.defaultExpenseAccountId),
        eq(accounts.companyId, params.companyId)
      )
    );
  if (!acc || acc.status !== "ACTIVE" || !acc.isPostable || acc.category !== "EXPENSE") {
    throw new ValidationError(
      "Default Expense Account must be an active, postable EXPENSE account in this company."
    );
  }

  if (params.defaultTaxCodeId) {
    const [tc] = await db
      .select()
      .from(taxCodes)
      .where(
        and(eq(taxCodes.id, params.defaultTaxCodeId), eq(taxCodes.companyId, params.companyId))
      );
    if (!tc) throw new ValidationError("Default tax code does not belong to this company.");
  }

  const [dup] = await db
    .select()
    .from(expenseCategories)
    .where(
      and(eq(expenseCategories.companyId, params.companyId), eq(expenseCategories.code, code))
    );
  if (dup) throw new ConflictError(`Expense category ${code} already exists.`);

  const [created] = await db
    .insert(expenseCategories)
    .values({
      companyId: params.companyId,
      code,
      name: params.name.trim(),
      description: params.description?.trim() ?? null,
      defaultExpenseAccountId: acc.id,
      defaultTaxCodeId: params.defaultTaxCodeId ?? null,
      taxTreatment: params.taxTreatment ?? "EXCLUSIVE",
      requiresReceipt: params.requiresReceipt ?? true,
      requiresApproval: params.requiresApproval ?? true,
      maxClaimAmount:
        params.maxClaimAmount != null && toDecimal(params.maxClaimAmount).gt(0)
          ? toFixedMoney4(params.maxClaimAmount)
          : null,
      enforceBudgetControl: params.enforceBudgetControl ?? true,
      status: "ACTIVE",
      createdByUserId: params.actorUserId,
    })
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "expenses.category_created",
    targetType: "expense_category",
    targetId: created.id,
    metadata: { code: created.code },
  });

  return created;
}

export async function listExpensePolicies(companyId: string) {
  return getDb()
    .select()
    .from(expensePolicies)
    .where(eq(expensePolicies.companyId, companyId))
    .orderBy(asc(expensePolicies.code));
}

export async function createExpensePolicy(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  code: string;
  name: string;
  description?: string | null;
  maxSingleExpenseAmount?: string | number | null;
  maxClaimTotalAmount?: string | number | null;
  receiptRequiredAboveAmount?: string | number | null;
  submissionDeadlineDays?: number | null;
  managerApprovalThreshold?: string | number;
  financeApprovalThreshold?: string | number;
  mileageRatePerUnit?: string | number | null;
  mileageUnit?: MileageUnit;
  perDiemDailyRate?: string | number | null;
  allowedCategoryIds?: string[];
  allowPolicyExceptions?: boolean;
}) {
  const db = getDb();
  const code = params.code.trim().toUpperCase();

  const [dup] = await db
    .select()
    .from(expensePolicies)
    .where(and(eq(expensePolicies.companyId, params.companyId), eq(expensePolicies.code, code)));
  if (dup) throw new ConflictError(`Expense policy ${code} already exists.`);

  const [created] = await db
    .insert(expensePolicies)
    .values({
      companyId: params.companyId,
      code,
      name: params.name.trim(),
      description: params.description?.trim() ?? null,
      maxSingleExpenseAmount:
        params.maxSingleExpenseAmount != null && toDecimal(params.maxSingleExpenseAmount).gt(0)
          ? toFixedMoney4(params.maxSingleExpenseAmount)
          : null,
      maxClaimTotalAmount:
        params.maxClaimTotalAmount != null && toDecimal(params.maxClaimTotalAmount).gt(0)
          ? toFixedMoney4(params.maxClaimTotalAmount)
          : null,
      receiptRequiredAboveAmount:
        params.receiptRequiredAboveAmount != null &&
        toDecimal(params.receiptRequiredAboveAmount).gte(0)
          ? toFixedMoney4(params.receiptRequiredAboveAmount)
          : null,
      submissionDeadlineDays: params.submissionDeadlineDays ?? null,
      managerApprovalThreshold: toFixedMoney4(params.managerApprovalThreshold ?? 0),
      financeApprovalThreshold: toFixedMoney4(params.financeApprovalThreshold ?? 500),
      mileageRatePerUnit:
        params.mileageRatePerUnit != null && toDecimal(params.mileageRatePerUnit).gt(0)
          ? toFixedMoney4(params.mileageRatePerUnit)
          : null,
      mileageUnit: params.mileageUnit ?? "KM",
      perDiemDailyRate:
        params.perDiemDailyRate != null && toDecimal(params.perDiemDailyRate).gt(0)
          ? toFixedMoney4(params.perDiemDailyRate)
          : null,
      allowedCategoryIds: params.allowedCategoryIds ?? [],
      allowPolicyExceptions: params.allowPolicyExceptions ?? true,
      isActive: true,
      createdByUserId: params.actorUserId,
    })
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "expenses.policy_created",
    targetType: "expense_policy",
    targetId: created.id,
    metadata: { code: created.code },
  });

  return created;
}

export async function registerExpenseReceiptAttachment(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  canViewAll: boolean;
  claimId: string;
  claimLineId?: string | null;
  documentCategory?: ExpenseReceiptCategory;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  contentFingerprint?: string | null;
  requestPresignedUpload?: boolean;
}) {
  const db = getDb();
  const [claim] = await db
    .select()
    .from(expenseClaims)
    .where(
      and(eq(expenseClaims.id, params.claimId), eq(expenseClaims.companyId, params.companyId))
    );
  if (!claim) throw new NotFoundError("Expense claim not found.");

  const [emp] = await db
    .select()
    .from(employeeExpenseProfiles)
    .where(eq(employeeExpenseProfiles.id, claim.employeeProfileId));
  if (!emp) throw new NotFoundError("Employee profile not found.");

  if (!params.canViewAll && emp.userId !== params.actorUserId && claim.createdByUserId !== params.actorUserId) {
    throw new AuthorizationError("You do not have permission to attach receipts to another employee's claim.");
  }

  const validated = validateUploadMetadata({
    fileName: params.fileName,
    mimeType: params.mimeType,
    sizeBytes: params.sizeBytes,
  });

  const docId = randomUUID().replace(/-/g, "");
  const objectKey = buildTenantObjectKey({
    organizationId: params.organizationId,
    companyId: params.companyId,
    entityType: "expense_receipts",
    documentId: docId,
    fileName: validated.sanitizedName,
  });

  let isDuplicateFingerprint = false;
  const cleanFp = params.contentFingerprint?.trim() || null;
  if (cleanFp) {
    const [existingFp] = await db
      .select()
      .from(expenseReceipts)
      .where(
        and(
          eq(expenseReceipts.companyId, params.companyId),
          eq(expenseReceipts.contentFingerprint, cleanFp)
        )
      );
    if (existingFp) isDuplicateFingerprint = true;
  }

  const settings = await getOrInitExpenseSettings(params.companyId);
  const retentionDate = new Date();
  retentionDate.setUTCFullYear(retentionDate.getUTCFullYear() + settings.receiptRetentionYears);
  const retentionUntilDate = retentionDate.toISOString().slice(0, 10);

  let presignedUploadUrl: string | null = null;
  if (params.requestPresignedUpload) {
    try {
      const presigned = await createPresignedUploadUrl({
        organizationId: params.organizationId,
        companyId: params.companyId,
        objectKey,
        fileName: validated.sanitizedName,
        mimeType: validated.mimeType,
        sizeBytes: validated.sizeBytes,
      });
      presignedUploadUrl = presigned.url;
    } catch {
      presignedUploadUrl = null;
    }
  }

  const [receipt] = await db
    .insert(expenseReceipts)
    .values({
      companyId: params.companyId,
      claimId: claim.id,
      claimLineId: params.claimLineId ?? null,
      employeeProfileId: emp.id,
      documentCategory: params.documentCategory ?? "RECEIPT",
      fileName: validated.sanitizedName,
      mimeType: validated.mimeType,
      sizeBytes: validated.sizeBytes,
      storageObjectKey: objectKey,
      contentFingerprint: cleanFp,
      isDuplicateFingerprint,
      retentionUntilDate,
      uploadedByUserId: params.actorUserId,
    })
    .returning();

  return { receipt, presignedUploadUrl };
}

export async function getExpenseReceiptPresignedDownload(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  canViewAll: boolean;
  receiptId: string;
}) {
  const db = getDb();
  const [receipt] = await db
    .select()
    .from(expenseReceipts)
    .where(
      and(
        eq(expenseReceipts.id, params.receiptId),
        eq(expenseReceipts.companyId, params.companyId)
      )
    );
  if (!receipt) throw new NotFoundError("Receipt attachment not found.");

  const [emp] = await db
    .select()
    .from(employeeExpenseProfiles)
    .where(eq(employeeExpenseProfiles.id, receipt.employeeProfileId));

  if (!params.canViewAll && emp?.userId !== params.actorUserId && receipt.uploadedByUserId !== params.actorUserId) {
    throw new AuthorizationError("You do not have permission to download another employee's receipt.");
  }

  const signed = await createPresignedDownloadUrl({
    organizationId: params.organizationId,
    companyId: params.companyId,
    objectKey: receipt.storageObjectKey,
  });

  return { receipt, downloadUrl: signed.url, expiresInSeconds: signed.expiresInSeconds };
}

export async function listClaimReceipts(companyId: string, claimId: string) {
  return getDb()
    .select()
    .from(expenseReceipts)
    .where(and(eq(expenseReceipts.companyId, companyId), eq(expenseReceipts.claimId, claimId)))
    .orderBy(desc(expenseReceipts.createdAt));
}
