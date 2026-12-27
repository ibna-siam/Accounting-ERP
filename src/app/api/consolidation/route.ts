import { NextResponse } from "next/server";
import { z } from "zod";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  addConsolidationMember,
  approveIntercompanyTransaction,
  createConsolidationGroup,
  createIntercompanyTransaction,
  generateConsolidatedStatements,
  listConsolidationOverview,
  recordConsolidationElimination,
} from "@/server/enterprise/consolidation-service";

const consolidationActionSchema = z.union([
  z.object({
    action: z.literal("create_group"),
    organizationId: z.string().uuid(),
    code: z.string().trim().min(2).max(32),
    name: z.string().trim().min(2).max(160),
    reportingCurrency: z.string().trim().length(3).optional(),
    parentCompanyId: z.string().uuid().optional().nullable(),
  }),
  z.object({
    action: z.literal("add_member"),
    organizationId: z.string().uuid(),
    groupId: z.string().uuid(),
    companyId: z.string().uuid(),
    ownershipPercent: z.union([z.string(), z.number()]).optional(),
  }),
  z.object({
    action: z.literal("create_intercompany"),
    organizationId: z.string().uuid(),
    groupId: z.string().uuid().optional().nullable(),
    referenceNumber: z.string().trim().min(2).max(60),
    fromCompanyId: z.string().uuid(),
    toCompanyId: z.string().uuid(),
    transactionType: z.enum(["INVOICE_BILL", "LOAN", "TRANSFER", "JOURNAL"]),
    transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    currencyCode: z.string().trim().length(3).optional(),
    amount: z.union([z.string(), z.number()]),
    description: z.string().trim().min(2).max(300),
  }),
  z.object({
    action: z.literal("approve_intercompany"),
    organizationId: z.string().uuid(),
    transactionId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("add_elimination"),
    organizationId: z.string().uuid(),
    groupId: z.string().uuid(),
    periodKey: z.string().trim().min(4).max(32),
    eliminationType: z.enum(["IC_AR_AP", "IC_REVENUE_EXPENSE", "TRANSLATION_RESERVE"]),
    accountCategory: z.enum(["ASSET", "LIABILITY", "EQUITY", "INCOME", "EXPENSE"]),
    amount: z.union([z.string(), z.number()]),
    description: z.string().trim().min(2).max(300),
    sourceIntercompanyId: z.string().uuid().optional().nullable(),
  }),
]);

export async function GET(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const url = new URL(request.url);
    const organizationId = url.searchParams.get("organizationId") ?? "";
    if (!organizationId) throw new ValidationError("organizationId is required.");
    await requirePermission("consolidation.view", { organizationId });

    const groupId = url.searchParams.get("groupId");
    if (groupId) {
      const statements = await generateConsolidatedStatements({
        organizationId,
        groupId,
        periodKey: url.searchParams.get("periodKey") || undefined,
      });
      return NextResponse.json({ statements, correlationId });
    }

    const data = await listConsolidationOverview(organizationId);
    return NextResponse.json({ ...data, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = consolidationActionSchema.safeParse(body);
    if (!parsed.success) throw new ValidationError("Invalid consolidation payload.");
    const d = parsed.data;
    const ctx = await requirePermission("consolidation.manage", { organizationId: d.organizationId });

    if (d.action === "create_group") {
      const group = await createConsolidationGroup({ ...d, actorUserId: ctx.user.id });
      return NextResponse.json({ group, correlationId }, { status: 201 });
    }
    if (d.action === "add_member") {
      const member = await addConsolidationMember(d);
      return NextResponse.json({ member, correlationId }, { status: 201 });
    }
    if (d.action === "create_intercompany") {
      const transaction = await createIntercompanyTransaction({ ...d, actorUserId: ctx.user.id });
      return NextResponse.json({ transaction, correlationId }, { status: 201 });
    }
    if (d.action === "approve_intercompany") {
      const transaction = await approveIntercompanyTransaction({ ...d, actorUserId: ctx.user.id });
      return NextResponse.json({ transaction, correlationId });
    }
    const elimination = await recordConsolidationElimination({ ...d, actorUserId: ctx.user.id });
    return NextResponse.json({ elimination, correlationId }, { status: 201 });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
