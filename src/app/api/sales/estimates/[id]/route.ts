import { NextResponse } from "next/server";
import { z } from "zod";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  convertEstimateToInvoice,
  getEstimateDetail,
  transitionEstimateStatus,
} from "@/server/sales/estimates-service";

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.enum(["send", "accept", "decline", "expire"]),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("convert"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    issueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }),
]);

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const { id } = await context.params;
    const url = new URL(request.url);
    const organizationId = url.searchParams.get("organizationId") ?? "";
    const companyId = url.searchParams.get("companyId") ?? "";
    if (!organizationId || !companyId) {
      throw new ValidationError("organizationId and companyId are required.");
    }

    await requirePermission("estimates.view", { organizationId, companyId });
    const estimate = await getEstimateDetail({ companyId, estimateId: id });

    return NextResponse.json({ estimate, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = actionSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid estimate action payload.");
    }

    if (parsed.data.action === "convert") {
      const ctx = await requirePermission("estimates.convert", {
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
      });
      const invoice = await convertEstimateToInvoice({
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
        estimateId: id,
        actorUserId: ctx.user.id,
        issueDate: parsed.data.issueDate,
      });
      return NextResponse.json({ invoice, correlationId }, { status: 201 });
    }

    const permMap = {
      send: "estimates.send",
      accept: "estimates.accept",
      decline: "estimates.accept",
      expire: "estimates.update",
    } as const;

    const statusMap = {
      send: "SENT",
      accept: "ACCEPTED",
      decline: "DECLINED",
      expire: "EXPIRED",
    } as const;

    const ctx = await requirePermission(permMap[parsed.data.action], {
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
    });

    const estimate = await transitionEstimateStatus({
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
      estimateId: id,
      actorUserId: ctx.user.id,
      nextStatus: statusMap[parsed.data.action],
    });

    return NextResponse.json({ estimate, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
