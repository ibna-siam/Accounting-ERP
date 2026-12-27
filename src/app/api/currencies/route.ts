import { NextResponse } from "next/server";
import { z } from "zod";
import { EXCHANGE_RATE_TYPES } from "@/lib/db/schema";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  addExchangeRate,
  listMultiCurrencyOverview,
  runFxRevaluation,
  upsertCurrency,
} from "@/server/enterprise/multi-currency-service";

const currencyActionSchema = z.union([
  z.object({
    action: z.literal("add_currency"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    code: z.string().trim().length(3),
    name: z.string().trim().min(2).max(80),
    symbol: z.string().trim().max(8).optional(),
    decimalPlaces: z.number().int().min(0).max(4).optional(),
    isBaseCurrency: z.boolean().optional(),
    isFunctionalCurrency: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("add_rate"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    fromCurrency: z.string().trim().length(3),
    toCurrency: z.string().trim().length(3),
    rateType: z.enum(EXCHANGE_RATE_TYPES),
    rate: z.union([z.string(), z.number()]),
    effectiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }),
  z.object({
    action: z.literal("revalue"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    periodEndDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    accountId: z.string().uuid(),
    fxGainLossAccountId: z.string().uuid(),
    foreignCurrency: z.string().trim().length(3),
    functionalCurrency: z.string().trim().length(3),
    foreignBalance: z.union([z.string(), z.number()]),
    carryingFunctionalAmount: z.union([z.string(), z.number()]),
    closingRate: z.union([z.string(), z.number()]),
  }),
]);

export async function GET(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const url = new URL(request.url);
    const organizationId = url.searchParams.get("organizationId") ?? "";
    const companyId = url.searchParams.get("companyId") ?? "";
    if (!organizationId || !companyId) throw new ValidationError("organizationId and companyId are required.");
    await requirePermission("currency.view", { organizationId, companyId });
    const data = await listMultiCurrencyOverview(companyId);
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
    const parsed = currencyActionSchema.safeParse(body);
    if (!parsed.success) throw new ValidationError("Invalid multi-currency payload.");
    const d = parsed.data;
    const ctx = await requirePermission("currency.manage", { organizationId: d.organizationId, companyId: d.companyId });

    if (d.action === "add_currency") {
      const currency = await upsertCurrency(d);
      return NextResponse.json({ currency, correlationId }, { status: 201 });
    }
    if (d.action === "add_rate") {
      const rate = await addExchangeRate({ ...d, actorUserId: ctx.user.id });
      return NextResponse.json({ rate, correlationId }, { status: 201 });
    }
    const revaluation = await runFxRevaluation({ ...d, actorUserId: ctx.user.id });
    return NextResponse.json({ revaluation, correlationId }, { status: 201 });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
