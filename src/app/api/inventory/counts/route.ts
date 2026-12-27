import { NextResponse } from "next/server";
import { z } from "zod";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  createStockCount,
  getStockCountDetail,
  listStockCounts,
  transitionStockCount,
} from "@/server/inventory/operations-service";

const countActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    warehouseId: z.string().uuid(),
    countDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    notes: z.string().trim().max(500).optional().nullable(),
    lines: z
      .array(
        z.object({
          itemId: z.string().uuid(),
          countedQuantity: z.union([z.string(), z.number()]),
          notes: z.string().trim().max(300).optional().nullable(),
        })
      )
      .min(1),
  }),
  z.object({
    action: z.enum(["submit", "approve", "reject", "post"]),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    countId: z.string().uuid(),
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

    await requirePermission("inventory.view", { organizationId, companyId });
    const countId = url.searchParams.get("countId");
    if (countId) {
      const detail = await getStockCountDetail({ companyId, countId });
      return NextResponse.json({ ...detail, correlationId });
    }

    const counts = await listStockCounts(companyId);
    return NextResponse.json({ counts, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = countActionSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid stock count payload.");
    }

    const d = parsed.data;
    if (d.action === "create") {
      const ctx = await requirePermission("inventory.counts.create", {
        organizationId: d.organizationId,
        companyId: d.companyId,
      });
      const count = await createStockCount({
        ...d,
        actorUserId: ctx.user.id,
      });
      return NextResponse.json({ count, correlationId }, { status: 201 });
    }

    const perm =
      d.action === "submit" ? "inventory.counts.create" : "inventory.counts.approve";
    const ctx = await requirePermission(perm, {
      organizationId: d.organizationId,
      companyId: d.companyId,
    });
    const count = await transitionStockCount({
      organizationId: d.organizationId,
      companyId: d.companyId,
      actorUserId: ctx.user.id,
      countId: d.countId,
      action: d.action,
    });
    return NextResponse.json({ count, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
