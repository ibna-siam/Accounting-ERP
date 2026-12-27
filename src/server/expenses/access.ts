import "server-only";
import { AuthorizationError } from "@/lib/errors";
import { requireCompanyAccess } from "@/server/auth/guards";

/**
 * Resolves company access for expense routes that support both "own" and "all" visibility,
 * enforcing that the company belongs to the requested organization.
 */
export async function requireExpenseCompanyContext(scope: {
  organizationId: string;
  companyId: string;
}) {
  const ctx = await requireCompanyAccess(scope.companyId);
  if (ctx.company.organizationId !== scope.organizationId) {
    throw new AuthorizationError("Company does not belong to the specified organization.");
  }
  return ctx;
}
