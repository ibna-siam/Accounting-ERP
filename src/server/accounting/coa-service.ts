import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  accounts,
  journalLines,
  type AccountCategory,
  type NormalBalance,
} from "@/lib/db/schema";
import { AuthorizationError, ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { recordAuditEvent } from "@/server/audit/service";
import { withTransaction } from "@/server/transactions/with-transaction";

export function isCategoryNormalBalanceValid(
  category: AccountCategory,
  normalBalance: NormalBalance
): boolean {
  // Standard accounting classification: Assets & Expenses normally Debit; Liabilities, Equity & Income normally Credit
  // Contra-accounts (e.g., Accumulated Depreciation, Drawings) are permitted with explicit opposite normal balance.
  if (category === "ASSET" || category === "EXPENSE") {
    return normalBalance === "DEBIT" || normalBalance === "CREDIT";
  }
  return normalBalance === "CREDIT" || normalBalance === "DEBIT";
}

export function defaultNormalBalanceForCategory(category: AccountCategory): NormalBalance {
  return category === "ASSET" || category === "EXPENSE" ? "DEBIT" : "CREDIT";
}

export function detectCircularHierarchy(
  accountId: string,
  candidateParentId: string | null | undefined,
  parentMap: Map<string, string | null>
): boolean {
  if (!candidateParentId) return false;
  if (candidateParentId === accountId) return true;

  const visited = new Set<string>([accountId]);
  let current: string | null | undefined = candidateParentId;
  while (current) {
    if (visited.has(current)) return true;
    visited.add(current);
    current = parentMap.get(current) ?? null;
  }
  return false;
}

export async function listCompanyAccounts(params: {
  companyId: string;
  category?: string;
  status?: string;
  search?: string;
}) {
  const db = getDb();
  const rows = await db
    .select()
    .from(accounts)
    .where(eq(accounts.companyId, params.companyId))
    .orderBy(asc(accounts.code));

  return rows.filter((r) => {
    if (params.category && r.category !== params.category) return false;
    if (params.status && r.status !== params.status) return false;
    if (params.search) {
      const q = params.search.toLowerCase();
      if (!r.code.toLowerCase().includes(q) && !r.name.toLowerCase().includes(q)) return false;
    }
    return true;
  });
}

export async function createAccount(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  code: string;
  name: string;
  category: AccountCategory;
  subtype: string;
  parentAccountId?: string | null;
  isPostable?: boolean;
  normalBalance?: NormalBalance;
  cashFlowCategory?: string | null;
  description?: string | null;
}) {
  const normalBalance = params.normalBalance ?? defaultNormalBalanceForCategory(params.category);
  if (!isCategoryNormalBalanceValid(params.category, normalBalance)) {
    throw new ValidationError("Incompatible account category and normal balance.");
  }

  return withTransaction(async (tx) => {
    const existingCode = await tx
      .select({ id: accounts.id })
      .from(accounts)
      .where(and(eq(accounts.companyId, params.companyId), eq(accounts.code, params.code.trim())));

    if (existingCode.length > 0) {
      throw new ConflictError(`Account code '${params.code}' already exists in this company.`);
    }

    if (params.parentAccountId) {
      const [parent] = await tx
        .select()
        .from(accounts)
        .where(and(eq(accounts.id, params.parentAccountId), eq(accounts.companyId, params.companyId)));
      if (!parent) {
        throw new ValidationError("Parent account does not exist in this company.");
      }
      if (parent.category !== params.category) {
        throw new ValidationError("Child account must share the same category as its parent account.");
      }
    }

    const [created] = await tx
      .insert(accounts)
      .values({
        companyId: params.companyId,
        code: params.code.trim(),
        name: params.name.trim(),
        category: params.category,
        subtype: params.subtype.trim(),
        parentAccountId: params.parentAccountId ?? null,
        isPostable: params.isPostable ?? true,
        isSystem: false,
        normalBalance,
        cashFlowCategory: params.cashFlowCategory ?? null,
        description: params.description ?? null,
        status: "ACTIVE",
      })
      .returning();

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "account.created",
        targetType: "account",
        targetId: created.id,
        metadata: { code: created.code, name: created.name, category: created.category },
      },
      tx
    );

    return created;
  });
}

export async function updateAccount(params: {
  organizationId: string;
  companyId: string;
  accountId: string;
  actorUserId: string;
  name?: string;
  subtype?: string;
  parentAccountId?: string | null;
  isPostable?: boolean;
  description?: string | null;
  status?: "ACTIVE" | "INACTIVE";
}) {
  return withTransaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(accounts)
      .where(and(eq(accounts.id, params.accountId), eq(accounts.companyId, params.companyId)));

    if (!existing) throw new NotFoundError("Account not found in this company.");
    if (existing.status === "ARCHIVED") {
      throw new ValidationError("Archived accounts cannot be modified.");
    }
    if (existing.isSystem && params.status === "INACTIVE") {
      throw new AuthorizationError("System accounts cannot be deactivated.");
    }

    if (params.parentAccountId !== undefined) {
      if (params.parentAccountId === existing.id) {
        throw new ValidationError("An account cannot be its own parent.");
      }
      const companyAccounts = await tx
        .select({ id: accounts.id, parentAccountId: accounts.parentAccountId, category: accounts.category })
        .from(accounts)
        .where(eq(accounts.companyId, params.companyId));

      if (params.parentAccountId) {
        const parent = companyAccounts.find((a) => a.id === params.parentAccountId);
        if (!parent) throw new ValidationError("Parent account not found in this company.");
        if (parent.category !== existing.category) {
          throw new ValidationError("Parent account must have the same category.");
        }
      }

      const parentMap = new Map(companyAccounts.map((a) => [a.id, a.parentAccountId]));
      if (detectCircularHierarchy(existing.id, params.parentAccountId, parentMap)) {
        throw new ValidationError("Circular account hierarchy detected.");
      }
    }

    const [updated] = await tx
      .update(accounts)
      .set({
        ...(params.name ? { name: params.name.trim() } : {}),
        ...(params.subtype ? { subtype: params.subtype.trim() } : {}),
        ...(params.parentAccountId !== undefined ? { parentAccountId: params.parentAccountId } : {}),
        ...(params.isPostable !== undefined ? { isPostable: params.isPostable } : {}),
        ...(params.description !== undefined ? { description: params.description } : {}),
        ...(params.status ? { status: params.status } : {}),
        updatedAt: new Date(),
      })
      .where(eq(accounts.id, existing.id))
      .returning();

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "account.updated",
        targetType: "account",
        targetId: updated.id,
        metadata: { code: updated.code },
      },
      tx
    );

    return updated;
  });
}

export async function archiveAccount(params: {
  organizationId: string;
  companyId: string;
  accountId: string;
  actorUserId: string;
}) {
  return withTransaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(accounts)
      .where(and(eq(accounts.id, params.accountId), eq(accounts.companyId, params.companyId)));

    if (!existing) throw new NotFoundError("Account not found.");
    if (existing.isSystem) {
      throw new AuthorizationError("System accounts cannot be archived.");
    }

    const usedLines = await tx
      .select({ id: journalLines.id })
      .from(journalLines)
      .where(and(eq(journalLines.companyId, params.companyId), eq(journalLines.accountId, existing.id)))
      .limit(1);

    if (usedLines.length > 0) {
      throw new ConflictError("Accounts with journal activity cannot be deleted or archived; deactivate instead.");
    }

    const [archived] = await tx
      .update(accounts)
      .set({ status: "ARCHIVED", updatedAt: new Date() })
      .where(eq(accounts.id, existing.id))
      .returning();

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "account.archived",
        targetType: "account",
        targetId: archived.id,
        metadata: { code: archived.code },
      },
      tx
    );

    return archived;
  });
}
