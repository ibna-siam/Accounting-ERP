import { NextResponse } from "next/server";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  getCogsReport,
  getStockMovementReport,
  getStockOnHandReport,
} from "@/server/inventory/reporting-service";

function sanitizeCsvCell(val: unknown): string {
  const s = String(val ?? "");
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function GET(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const url = new URL(request.url);
    const organizationId = url.searchParams.get("organizationId") ?? "";
    const companyId = url.searchParams.get("companyId") ?? "";
    const type = url.searchParams.get("type") ?? "stock_on_hand";
    if (!organizationId || !companyId) {
      throw new ValidationError("organizationId and companyId are required.");
    }

    await requirePermission("inventory.export", { organizationId, companyId });

    let lines: string[] = [];
    let filename = `inventory-${type}.csv`;

    if (type === "stock_on_hand") {
      const rows = await getStockOnHandReport({ companyId });
      lines = [
        "sku,item_name,warehouse_code,unit,valuation_method,on_hand,reserved,available,avg_unit_cost,total_value",
        ...rows.map((r) =>
          [
            r.sku,
            r.itemName,
            r.warehouseCode,
            r.baseUnitCode,
            r.valuationMethod,
            r.quantityOnHand,
            r.quantityReserved,
            r.quantityAvailable,
            r.averageUnitCost,
            r.totalValue,
          ]
            .map(sanitizeCsvCell)
            .join(",")
        ),
      ];
    } else if (type === "movements") {
      const rows = await getStockMovementReport({ companyId, limit: 500 });
      lines = [
        "date,sku,item_name,warehouse,movement_type,source_type,reference,qty_delta,running_qty,unit_cost,total_cost",
        ...rows.map((r) =>
          [
            r.movement.transactionDate,
            r.sku,
            r.itemName,
            r.warehouseCode,
            r.movement.movementType,
            r.movement.sourceType,
            r.movement.referenceNumber ?? "",
            r.movement.quantityDelta,
            r.movement.runningQuantity,
            r.movement.unitCost,
            r.movement.totalCost,
          ]
            .map(sanitizeCsvCell)
            .join(",")
        ),
      ];
    } else if (type === "cogs") {
      const report = await getCogsReport({ companyId });
      lines = [
        "date,reference,sku,item_name,warehouse,qty_sold,valuation_method,unit_cost,total_cogs,journal_entry_id",
        ...report.rows.map((r) =>
          [
            r.transactionDate,
            r.referenceNumber ?? "",
            r.sku,
            r.itemName,
            r.warehouseCode,
            r.quantitySold,
            r.valuationMethod,
            r.unitCost,
            r.totalCogs,
            r.journalEntryId ?? "",
          ]
            .map(sanitizeCsvCell)
            .join(",")
        ),
      ];
    } else {
      throw new ValidationError("Unsupported export type.");
    }

    return new NextResponse(lines.join("\n"), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
