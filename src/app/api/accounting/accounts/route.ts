import { NextResponse } from "next/server";
import { z } from "zod";
import { ACCOUNT_CATEGORIES, NORMAL_BALANCES } from "@/lib/db/schema";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { archiveAccount, createAccount, listCompanyAccounts, updateAccount } from "@/server/accounting/coa-service";
import { requirePermission } from "@/server/auth/guards";

const createSchema = z.object({
  organizationId: z.string().uuid(),
  companyId: z.string().uuid(),
  code: z.string().trim().min(1).max(32),
  name: z.string().trim().min(1).max(120),
  category: z.enum(ACCOUNT_CATEGORIES),
  subtype: z.string().trim().min(1).max(80),
  parentAccountId: z.string().uuid().nullable().optional(),
  isPostable: z.boolean().default(true),
  normalBalance: z.enum(NORMAL_BALANCES).optional(),
  cashFlowCategory: z.string().max(32).nullable().optional(),
  description: z.string().max(500).nullable().optional(),
});

const patchSchema = z.object({
  organizationId: z.string().uuid(),
  companyId: z.string().uuid(),
  accountId: z.string().uuid(),
  action: z.enum(["update", "archive"]).default("update"),
  name: z.string().trim().min(1).max(120).optional(),
  subtype: z.string().trim().min(1).max(80).optional(),
  parentAccountId: z.string().uuid().nullable().optional(),
  isPostable: z.boolean().optional(),
  description: z.string().max(500).nullable().optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
});

export async function GET(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const url = new URL(request.url);
    const organizationId = url.searchParams.get("organizationId") ?? "";
    const companyId = url.searchParams.get("companyId") ?? "";
    if (!organizationId || !companyId) throw new ValidationError("organizationId and companyId are required.");

    await requirePermission("accounts.view", { organizationId, companyId });
    const items = await listCompanyAccounts({
      companyId,
      category: url.searchParams.get("category") ?? undefined,
      status: url.searchParams.get("status") ?? undefined,
      search: url.searchParams.get("search") ?? undefined,
    });
    return NextResponse.json({ items, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) throw new ValidationError("Invalid account payload.");

    const ctx = await requirePermission("accounts.create", {
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
    });
    const account = await createAccount({ ...parsed.data, actorUserId: ctx.user.id });
    return NextResponse.json({ account, correlationId }, { status: 201 });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function PATCH(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) throw new ValidationError("Invalid account update payload.");

    const perm = parsed.data.action === "archive" ? "accounts.archive" : "accounts.update";
    const ctx = await requirePermission(perm, {
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
    });

    const account =
      parsed.data.action === "archive"
        ? await archiveAccount({
            organizationId: parsed.data.organizationId,
            companyId: parsed.data.companyId,
            accountId: parsed.data.accountId,
            actorUserId: ctx.user.id,
          })
        : await updateAccount({
            ...parsed.data,
            actorUserId: ctx.user.id,
          });

    return NextResponse.json({ account, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
