import { NextResponse } from "next/server";
import { z } from "zod";
import {
  TAX_APPLICABILITIES,
  TAX_CODE_CATEGORIES,
  TAX_REGISTRATION_TYPES,
  TAX_REPORTING_FREQUENCIES,
  TAX_TREATMENTS,
  WITHHOLDING_CATEGORIES,
} from "@/lib/db/schema";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  createTaxCode,
  createTaxJurisdiction,
  createWithholdingCode,
  listTaxCodes,
  listTaxJurisdictions,
  listWithholdingCodes,
} from "@/server/tax/configuration-withholding-service";

const configActionSchema = z.union([
  z.object({
    action: z.literal("create_jurisdiction"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    code: z.string().trim().min(2).max(32),
    name: z.string().trim().min(2).max(160),
    countryCode: z.string().trim().min(2).max(3),
    regionName: z.string().trim().max(120).optional().nullable(),
    authorityName: z.string().trim().min(2).max(160),
    registrationType: z.enum(TAX_REGISTRATION_TYPES),
    taxIdNumber: z.string().trim().max(80).optional().nullable(),
    registrationNumber: z.string().trim().max(80).optional().nullable(),
    effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    effectiveTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
    reportingFrequency: z.enum(TAX_REPORTING_FREQUENCIES),
    currencyCode: z.string().trim().length(3).optional(),
    outputTaxAccountId: z.string().uuid().optional().nullable(),
    inputTaxAccountId: z.string().uuid().optional().nullable(),
    withholdingPayableAccountId: z.string().uuid().optional().nullable(),
    withholdingReceivableAccountId: z.string().uuid().optional().nullable(),
  }),
  z.object({
    action: z.literal("create_code"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    jurisdictionId: z.string().uuid().optional().nullable(),
    code: z.string().trim().min(2).max(32),
    name: z.string().trim().min(2).max(160),
    category: z.enum(TAX_CODE_CATEGORIES),
    applicability: z.enum(TAX_APPLICABILITIES),
    defaultTreatment: z.enum(TAX_TREATMENTS),
    ratePercent: z.union([z.string(), z.number()]),
    recoverablePercent: z.union([z.string(), z.number()]).optional(),
    exemptionReason: z.string().trim().max(240).optional().nullable(),
    effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    effectiveTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
    outputTaxAccountId: z.string().uuid().optional().nullable(),
    inputTaxAccountId: z.string().uuid().optional().nullable(),
    nonRecoverableExpenseAccountId: z.string().uuid().optional().nullable(),
  }),
  z.object({
    action: z.literal("create_wht_code"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    jurisdictionId: z.string().uuid().optional().nullable(),
    code: z.string().trim().min(2).max(32),
    name: z.string().trim().min(2).max(160),
    category: z.enum(WITHHOLDING_CATEGORIES),
    ratePercent: z.union([z.string(), z.number()]),
    effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    effectiveTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
    payableAccountId: z.string().uuid().optional().nullable(),
    receivableAccountId: z.string().uuid().optional().nullable(),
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

    await requirePermission("tax.view", { organizationId, companyId });
    const [jurisdictions, codes, withholdingCodes] = await Promise.all([
      listTaxJurisdictions(companyId),
      listTaxCodes(companyId),
      listWithholdingCodes(companyId),
    ]);

    return NextResponse.json({ jurisdictions, codes, withholdingCodes, correlationId });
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
      throw new ValidationError("Invalid tax configuration payload.");
    }

    const d = parsed.data;
    if (d.action === "create_jurisdiction") {
      const ctx = await requirePermission("tax.registrations.manage", {
        organizationId: d.organizationId,
        companyId: d.companyId,
      });
      const jurisdiction = await createTaxJurisdiction({
        ...d,
        actorUserId: ctx.user.id,
      });
      return NextResponse.json({ jurisdiction, correlationId }, { status: 201 });
    }

    if (d.action === "create_code") {
      const ctx = await requirePermission("tax.codes.manage", {
        organizationId: d.organizationId,
        companyId: d.companyId,
      });
      const taxCode = await createTaxCode({
        ...d,
        actorUserId: ctx.user.id,
      });
      return NextResponse.json({ taxCode, correlationId }, { status: 201 });
    }

    if (d.action !== "create_wht_code") {
      throw new ValidationError("Unsupported tax configuration action.");
    }
    const ctx = await requirePermission("tax.withholding.manage", {
      organizationId: d.organizationId,
      companyId: d.companyId,
    });
    const withholdingCode = await createWithholdingCode({
      ...d,
      actorUserId: ctx.user.id,
    });
    return NextResponse.json({ withholdingCode, correlationId }, { status: 201 });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
