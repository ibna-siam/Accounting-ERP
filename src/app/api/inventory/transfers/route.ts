import { NextResponse } from "next/server";
import { z } from "zod";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  completeWarehouseTransfer,
  initiateWarehouseTransfer,
  listTransfers,
} from "@/server/inventory/operations-service";

const transferActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("initiate"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    sourceWarehouseId: z.string().uuid(),
    destinationWarehouseId: z.string().uuid(),
    itemId: z.string().uuid(),
    quantity: z.union([z.string(), z.number()]),
    transferDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    notes: z.string().trim().max(500).optional().nullable(),
    idempotencyKey: z.string().trim().min(4).max(128),
  }),
  z.object({
    action: z.literal("complete"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    transferId: z.string().uuid(),
    receiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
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
    const transfers = await listTransfers(companyId);
    return NextResponse.json({ transfers, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = transferActionSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid warehouse transfer payload.");
    }

    const d = parsed.data;
    if (d.action === "initiate") {
      const ctx = await requirePermission("inventory.transfers.create", {
        organizationId: d.organizationId,
        companyId: d.companyId,
      });
      const transfer = await initiateWarehouseTransfer({
        ...d,
        actorUserId: ctx.user.id,
      });
      return NextResponse.json({ transfer, correlationId }, { status: 201 });
    }

    const ctx = await requirePermission("inventory.transfers.approve", {
      organizationId: d.organizationId,
      companyId: d.companyId,
    });
    const transfer = await completeWarehouseTransfer({
      ...d,
      actorUserId: ctx.user.id,
    });
    return NextResponse.json({ transfer, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
