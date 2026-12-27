import { NextResponse } from "next/server";
import { z } from "zod";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requireAuth } from "@/server/auth/guards";
import { switchActiveTenant } from "@/server/tenancy/service";

const switchSchema = z.object({
  organizationId: z.string().uuid(),
  companyId: z.string().uuid().nullable().optional(),
});

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const { user, session } = await requireAuth();
    const body = await request.json().catch(() => null);
    const parsed = switchSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid tenant switch payload.");
    }
    const switched = await switchActiveTenant({
      userId: user.id,
      sessionId: session.id,
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId ?? null,
    });
    return NextResponse.json({ ...switched, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
