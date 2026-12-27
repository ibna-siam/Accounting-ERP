import { NextResponse } from "next/server";
import { z } from "zod";
import { MILEAGE_UNITS, TAX_TREATMENTS } from "@/lib/db/schema";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  createEmployeeExpenseProfile,
  createExpenseCategory,
  createExpensePolicy,
  getOrInitExpenseSettings,
  listEmployeeExpenseProfiles,
  listExpenseCategories,
  listExpensePolicies,
  toggleEmployeeProfileStatus,
  updateExpenseSettings,
} from "@/server/expenses/master-storage-service";

const configActionSchema = z.union([
  z.object({
    action: z.literal("update_settings"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    defaultReimbursementLiabilityAccountId: z.string().uuid().optional().nullable(),
    defaultEmployeeAdvanceAccountId: z.string().uuid().optional().nullable(),
    requireManagerReview: z.boolean().optional(),
    requireFinanceReview: z.boolean().optional(),
    financeReviewThreshold: z.union([z.string(), z.number()]).optional(),
    receiptRetentionYears: z.number().int().min(1).max(30).optional(),
    allowSelfApproval: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("create_profile"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    employeeNumber: z.string().trim().min(2).max(40),
    userId: z.string().trim().min(1).optional().nullable(),
    contactId: z.string().uuid().optional().nullable(),
    displayName: z.string().trim().min(2).max(160),
    email: z.string().email().optional().nullable(),
    jobTitle: z.string().trim().max(120).optional().nullable(),
    departmentCode: z.string().trim().max(60).optional().nullable(),
    costCenterCode: z.string().trim().max(60).optional().nullable(),
    managerUserId: z.string().trim().optional().nullable(),
    defaultCurrency: z.string().trim().length(3).optional(),
    bankName: z.string().trim().max(120).optional().nullable(),
    bankAccountNumber: z.string().trim().max(60).optional().nullable(),
  }),
  z.object({
    action: z.literal("toggle_profile_status"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    profileId: z.string().uuid(),
    status: z.enum(["ACTIVE", "INACTIVE"]),
  }),
  z.object({
    action: z.literal("create_category"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    code: z.string().trim().min(2).max(40),
    name: z.string().trim().min(2).max(160),
    description: z.string().trim().max(300).optional().nullable(),
    defaultExpenseAccountId: z.string().uuid(),
    defaultTaxCodeId: z.string().uuid().optional().nullable(),
    taxTreatment: z.enum(TAX_TREATMENTS).optional(),
    requiresReceipt: z.boolean().optional(),
    requiresApproval: z.boolean().optional(),
    maxClaimAmount: z.union([z.string(), z.number()]).optional().nullable(),
    enforceBudgetControl: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("create_policy"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    code: z.string().trim().min(2).max(40),
    name: z.string().trim().min(2).max(160),
    description: z.string().trim().max(300).optional().nullable(),
    maxSingleExpenseAmount: z.union([z.string(), z.number()]).optional().nullable(),
    maxClaimTotalAmount: z.union([z.string(), z.number()]).optional().nullable(),
    receiptRequiredAboveAmount: z.union([z.string(), z.number()]).optional().nullable(),
    submissionDeadlineDays: z.number().int().min(1).max(3650).optional().nullable(),
    managerApprovalThreshold: z.union([z.string(), z.number()]).optional(),
    financeApprovalThreshold: z.union([z.string(), z.number()]).optional(),
    mileageRatePerUnit: z.union([z.string(), z.number()]).optional().nullable(),
    mileageUnit: z.enum(MILEAGE_UNITS).optional(),
    perDiemDailyRate: z.union([z.string(), z.number()]).optional().nullable(),
    allowedCategoryIds: z.array(z.string().uuid()).optional(),
    allowPolicyExceptions: z.boolean().optional(),
  }),
]);

export async function GET(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const url = new URL(request.url);
    const organizationId = url.searchParams.get("organizationId") ?? "";
    const companyId = url.searchParams.get("companyId") ?? "";
    if (!organizationId || !companyId) {
      throw new ValidationError("organizationId and companyId are required.");
    }

    await requirePermission("expenses.view", { organizationId, companyId });
    const [settings, profiles, categories, policies] = await Promise.all([
      getOrInitExpenseSettings(companyId),
      listEmployeeExpenseProfiles(companyId),
      listExpenseCategories(companyId),
      listExpensePolicies(companyId),
    ]);

    return NextResponse.json({
      settings,
      profiles,
      categories,
      policies,
      correlationId,
    });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = configActionSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid expense configuration payload.");
    }

    const d = parsed.data;
    if (d.action === "update_settings") {
      const ctx = await requirePermission("expenses.policies.manage", {
        organizationId: d.organizationId,
        companyId: d.companyId,
      });
      const settings = await updateExpenseSettings({ ...d, actorUserId: ctx.user.id });
      return NextResponse.json({ settings, correlationId });
    }

    if (d.action === "create_profile") {
      const ctx = await requirePermission("expenses.profiles.manage", {
        organizationId: d.organizationId,
        companyId: d.companyId,
      });
      const profile = await createEmployeeExpenseProfile({ ...d, actorUserId: ctx.user.id });
      return NextResponse.json({ profile, correlationId }, { status: 201 });
    }

    if (d.action === "toggle_profile_status") {
      const ctx = await requirePermission("expenses.profiles.manage", {
        organizationId: d.organizationId,
        companyId: d.companyId,
      });
      const profile = await toggleEmployeeProfileStatus({ ...d, actorUserId: ctx.user.id });
      return NextResponse.json({ profile, correlationId });
    }

    if (d.action === "create_category") {
      const ctx = await requirePermission("expenses.categories.manage", {
        organizationId: d.organizationId,
        companyId: d.companyId,
      });
      const category = await createExpenseCategory({ ...d, actorUserId: ctx.user.id });
      return NextResponse.json({ category, correlationId }, { status: 201 });
    }

    if (d.action !== "create_policy") {
      throw new ValidationError("Unsupported expense configuration action.");
    }
    const ctx = await requirePermission("expenses.policies.manage", {
      organizationId: d.organizationId,
      companyId: d.companyId,
    });
    const policy = await createExpensePolicy({ ...d, actorUserId: ctx.user.id });
    return NextResponse.json({ policy, correlationId }, { status: 201 });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
