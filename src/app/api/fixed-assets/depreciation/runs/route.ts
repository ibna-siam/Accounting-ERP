import { NextResponse } from "next/server";
import { z } from "zod";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  listDepreciationRuns,
  postDepreciationRun,
  previewDepreciationRun,
  reverseDepreciationRun,
} from "@/server/fixed-assets/depreciation-run-service";

const postSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("preview"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    periodYear: z.number().int().min(2000).max(2100),
    periodMonth: z.number().int().min(1).max(12),
  }),
  z.object({
    action: z.literal("post"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    periodYear: z.number().int().min(2000).max(2100),
    periodMonth: z.number().int().min(1).max(12),
    idempotencyKey: z.string().trim().min(4).max(128).optional(),
  }),
  z.object({
    action: z.literal("reverse"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    runId: z.string().uuid(),
    reason: z.string().trim().min(3).max(500),
    reversalDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    idempotencyKey: z.string().trim().min(4).max(128).optional(),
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

    await requirePermission("fixed_assets.depreciation.view", { organizationId, companyId });
    const runs = await listDepreciationRuns(companyId);

    return NextResponse.json({ runs, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = postSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid depreciation run payload.");
    }

    if (parsed.data.action === "preview") {
      await requirePermission("fixed_assets.depreciation.view", {
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
      });
      const preview = await previewDepreciationRun({
        companyId: parsed.data.companyId,
        periodYear: parsed.data.periodYear,
        periodMonth: parsed.data.periodMonth,
      });
      return NextResponse.json({ preview, correlationId });
    }

    if (parsed.data.action === "reverse") {
      const ctx = await requirePermission("fixed_assets.depreciation.reverse", {
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
      });
      const run = await reverseDepreciationRun({
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
        runId: parsed.data.runId,
        actorUserId: ctx.user.id,
        reason: parsed.data.reason,
        reversalDate: parsed.data.reversalDate,
        idempotencyKey: parsed.data.idempotencyKey ?? `depr-rev-${parsed.data.runId}`,
      });
      return NextResponse.json({ run, correlationId });
    }

    const ctx = await requirePermission("fixed_assets.depreciation.post", {
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
    });
    const run = await postDepreciationRun({
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
      actorUserId: ctx.user.id,
      periodYear: parsed.data.periodYear,
      periodMonth: parsed.data.periodMonth,
      idempotencyKey:
        parsed.data.idempotencyKey ??
        `depr-post-${parsed.data.periodYear}-${String(parsed.data.periodMonth).padStart(2, "0")}-${correlationId}`,
    });

    return NextResponse.json({ run, correlationId }, { status: 201 });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
