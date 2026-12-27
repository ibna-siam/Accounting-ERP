import { describe, expect, it } from "vitest";
import { GET as getAdvances, POST as postAdvances } from "@/app/api/expenses/advances/route";
import { GET as getClaims, POST as postClaims } from "@/app/api/expenses/claims/route";
import { GET as getClaimDetail, POST as postClaimDetail } from "@/app/api/expenses/claims/[id]/route";
import { GET as getConfig, POST as postConfig } from "@/app/api/expenses/configuration/route";
import { GET as getReceipts, POST as postReceipts } from "@/app/api/expenses/receipts/route";
import {
  GET as getReimbursements,
  POST as postReimbursements,
} from "@/app/api/expenses/reimbursements/route";
import { GET as getReports } from "@/app/api/expenses/reports/route";
import {
  assertValidEmployeeAdvanceTransition,
  assertValidExpenseClaimTransition,
  calculateExpenseClaimLine,
  computeClaimApprovalAllocation,
  computeMileageAmount,
  computePerDiemAmount,
  detectDuplicateExpenseCandidate,
  determineNextApprovalTarget,
  evaluateExpensePolicyCompliance,
  maskSensitiveAccount,
} from "@/server/expenses/engine";
import { PERMISSION_CATALOG } from "@/server/rbac/permissions";

describe("Phase 18: Expense Management, Advances, Reimbursements & RBAC", () => {
  it("masks employee reimbursement bank account numbers cleanly", () => {
    expect(maskSensitiveAccount("1234567890")).toBe("******7890");
    expect(maskSensitiveAccount("1234")).toBe("****");
    expect(maskSensitiveAccount(null)).toBeNull();
  });

  it("calculates standard, mileage, and per-diem expense lines with Phase 17 tax splits", () => {
    // Standard exclusive with 20% VAT and 50% recoverable input tax
    const std = calculateExpenseClaimLine({
      lineType: "STANDARD",
      amountBeforeTax: "100.00",
      taxTreatment: "EXCLUSIVE",
      taxCategory: "STANDARD",
      taxRatePercent: "20",
      recoverablePercent: "50",
    });
    expect(std.taxableAmount).toBe("100.0000");
    expect(std.taxAmount).toBe("20.0000");
    expect(std.recoverableTaxAmount).toBe("10.0000");
    expect(std.nonRecoverableTaxAmount).toBe("10.0000");
    expect(std.netExpenseAccountDebit).toBe("110.0000");
    expect(std.totalAmount).toBe("120.0000");

    // Standard inclusive 15% VAT (115.00 gross -> 100.00 net + 15.00 tax)
    const incl = calculateExpenseClaimLine({
      lineType: "STANDARD",
      amountBeforeTax: "115.00",
      taxTreatment: "INCLUSIVE",
      taxCategory: "STANDARD",
      taxRatePercent: "15",
      recoverablePercent: "100",
    });
    expect(incl.taxableAmount).toBe("100.0000");
    expect(incl.taxAmount).toBe("15.0000");
    expect(incl.recoverableTaxAmount).toBe("15.0000");
    expect(incl.totalAmount).toBe("115.0000");

    // Mileage claim using explicit policy rate
    const mileage = computeMileageAmount({ distance: "125.5", ratePerUnit: "0.67" });
    expect(mileage.amount).toBe("84.0850");
    const mileageLine = calculateExpenseClaimLine({
      lineType: "MILEAGE",
      mileageDistance: "100",
      mileageRatePerUnit: "0.50",
    });
    expect(mileageLine.totalAmount).toBe("50.0000");
    expect(mileageLine.taxAmount).toBe("0.0000");

    // Per-diem claim using explicit policy daily rate
    const perDiem = computePerDiemAmount({ eligibleDays: "3.5", dailyRate: "80.00" });
    expect(perDiem.amount).toBe("280.0000");

    expect(() => calculateExpenseClaimLine({ lineType: "STANDARD", amountBeforeTax: "0" })).toThrow();
    expect(() => computeMileageAmount({ distance: "0", ratePerUnit: "0.5" })).toThrow();
    expect(() => computePerDiemAmount({ eligibleDays: "2", dailyRate: "0" })).toThrow();
  });

  it("evaluates expense policy limits, deadlines, receipts, and duplicate warnings", () => {
    const res = evaluateExpensePolicyCompliance({
      claimDate: "2026-12-20",
      checkReceipts: true,
      policy: {
        maxSingleExpenseAmount: "200",
        maxClaimTotalAmount: "300",
        receiptRequiredAboveAmount: "25",
        submissionDeadlineDays: 30,
        allowedCategoryIds: ["cat-1"],
      },
      lines: [
        {
          lineNumber: 1,
          categoryId: "cat-1",
          categoryName: "Meals",
          expenseDate: "2026-11-01", // > 30 days old
          totalAmount: "250", // > 200 single limit and > 25 receipt rule
          hasReceipt: false,
        },
        {
          lineNumber: 2,
          categoryId: "cat-2", // disallowed
          categoryName: "Other",
          expenseDate: "2026-12-19",
          totalAmount: "100",
          hasReceipt: true,
        },
      ],
    });
    expect(res.compliant).toBe(false);
    expect(res.warnings.length).toBeGreaterThanOrEqual(4);

    // Duplicate detection on matching date + amount + normalized merchant
    expect(
      detectDuplicateExpenseCandidate(
        [{ expenseDate: "2026-12-10", totalAmount: "45.50", merchantName: "Metro Taxi" }],
        [{ expenseDate: "2026-12-10", totalAmount: "45.5000", merchantName: " metro taxi " }]
      )
    ).toBe(true);
    expect(
      detectDuplicateExpenseCandidate(
        [{ expenseDate: "2026-12-10", totalAmount: "45.50", merchantName: "Metro Taxi" }],
        [{ expenseDate: "2026-12-11", totalAmount: "45.50", merchantName: "Metro Taxi" }]
      )
    ).toBe(false);
  });

  it("handles partial approval pro-rata tax allocation and routing targets", () => {
    expect(
      determineNextApprovalTarget({
        claimedTotalAmount: "100",
        requireManagerReview: true,
        requireFinanceReview: true,
        financeReviewThreshold: "500",
        anyCategoryRequiresApproval: true,
      })
    ).toBe("MANAGER_REVIEW");

    expect(
      determineNextApprovalTarget({
        claimedTotalAmount: "800",
        requireManagerReview: false,
        requireFinanceReview: true,
        financeReviewThreshold: "500",
        anyCategoryRequiresApproval: true,
      })
    ).toBe("FINANCE_REVIEW");

    const partial = computeClaimApprovalAllocation([
      {
        id: "l1",
        totalAmount: "120.0000",
        recoverableTaxAmount: "20.0000",
        nonRecoverableTaxAmount: "0.0000",
        approvedAmount: "60.0000",
      },
      {
        id: "l2",
        totalAmount: "50.0000",
        recoverableTaxAmount: "0.0000",
        nonRecoverableTaxAmount: "0.0000",
        approvedAmount: "0.0000",
      },
    ]);
    expect(partial.claimStatus).toBe("PARTIALLY_APPROVED");
    expect(partial.approvedTotalAmount).toBe("60.0000");
    expect(partial.rejectedTotalAmount).toBe("110.0000");
    expect(partial.recoverableTaxTotal).toBe("10.0000");
    expect(partial.lineResults[0].proRataNetExpenseDebit).toBe("50.0000");
    expect(partial.lineResults[1].lineStatus).toBe("REJECTED");

    expect(() =>
      computeClaimApprovalAllocation([
        {
          id: "l1",
          totalAmount: "50.0000",
          recoverableTaxAmount: "0",
          nonRecoverableTaxAmount: "0",
          approvedAmount: "60.0000",
        },
      ])
    ).toThrow();
  });

  it("enforces expense claim and employee advance lifecycle transitions", () => {
    expect(() => assertValidExpenseClaimTransition("DRAFT", "MANAGER_REVIEW")).not.toThrow();
    expect(() => assertValidExpenseClaimTransition("MANAGER_REVIEW", "FINANCE_REVIEW")).not.toThrow();
    expect(() => assertValidExpenseClaimTransition("FINANCE_REVIEW", "APPROVED")).not.toThrow();
    expect(() => assertValidExpenseClaimTransition("APPROVED", "POSTED")).not.toThrow();
    expect(() => assertValidExpenseClaimTransition("POSTED", "REIMBURSEMENT_PENDING")).not.toThrow();
    expect(() => assertValidExpenseClaimTransition("REIMBURSEMENT_PENDING", "REIMBURSED")).not.toThrow();
    expect(() => assertValidExpenseClaimTransition("DRAFT", "REIMBURSED")).toThrow();
    expect(() => assertValidExpenseClaimTransition("CLOSED", "DRAFT")).toThrow();

    expect(() => assertValidEmployeeAdvanceTransition("DRAFT", "SUBMITTED")).not.toThrow();
    expect(() => assertValidEmployeeAdvanceTransition("SUBMITTED", "APPROVED")).not.toThrow();
    expect(() => assertValidEmployeeAdvanceTransition("APPROVED", "DISBURSED")).not.toThrow();
    expect(() => assertValidEmployeeAdvanceTransition("DISBURSED", "PARTIALLY_SETTLED")).not.toThrow();
    expect(() => assertValidEmployeeAdvanceTransition("PARTIALLY_SETTLED", "SETTLED")).not.toThrow();
    expect(() => assertValidEmployeeAdvanceTransition("DRAFT", "DISBURSED")).toThrow();
    expect(() => assertValidEmployeeAdvanceTransition("SETTLED", "DISBURSED")).toThrow();
  });

  it("registers all 21 expenses.* RBAC permissions and enforces API validation guards", async () => {
    const keys = PERMISSION_CATALOG.filter((p) => p.resource === "expenses").map((p) => p.key);
    expect(keys.length).toBe(21);
    expect(keys).toContain("expenses.claims.view_own");
    expect(keys).toContain("expenses.claims.view_all");
    expect(keys).toContain("expenses.claims.approve");
    expect(keys).toContain("expenses.claims.post");
    expect(keys).toContain("expenses.advances.disburse");
    expect(keys).toContain("expenses.advances.settle");
    expect(keys).toContain("expenses.reimbursements.process");
    expect(keys).toContain("expenses.reimbursements.reverse");
    expect(keys).toContain("expenses.reports.export");

    expect((await getConfig(new Request("http://localhost/api/expenses/configuration"))).status).toBe(400);
    expect((await getClaims(new Request("http://localhost/api/expenses/claims"))).status).toBe(400);
    expect(
      (
        await getClaimDetail(
          new Request("http://localhost/api/expenses/claims/00000000-0000-0000-0000-000000000001"),
          { params: Promise.resolve({ id: "00000000-0000-0000-0000-000000000001" }) }
        )
      ).status
    ).toBe(400);
    expect((await getReceipts(new Request("http://localhost/api/expenses/receipts"))).status).toBe(400);
    expect((await getAdvances(new Request("http://localhost/api/expenses/advances"))).status).toBe(400);
    expect((await getReimbursements(new Request("http://localhost/api/expenses/reimbursements"))).status).toBe(400);
    expect((await getReports(new Request("http://localhost/api/expenses/reports"))).status).toBe(400);

    // PDF export missing claimId
    expect(
      (
        await getReports(
          new Request(
            "http://localhost/api/expenses/reports?organizationId=00000000-0000-0000-0000-000000000001&companyId=00000000-0000-0000-0000-000000000002&format=pdf"
          )
        )
      ).status
    ).toBe(400);

    expect(
      (
        await postConfig(
          new Request("http://localhost/api/expenses/configuration", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "invalid" }),
          })
        )
      ).status
    ).toBe(400);
    expect(
      (
        await postClaims(
          new Request("http://localhost/api/expenses/claims", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ lines: [] }),
          })
        )
      ).status
    ).toBe(400);
    expect(
      (
        await postClaimDetail(
          new Request("http://localhost/api/expenses/claims/00000000-0000-0000-0000-000000000001", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "reject", reason: "x" }),
          }),
          { params: Promise.resolve({ id: "00000000-0000-0000-0000-000000000001" }) }
        )
      ).status
    ).toBe(400);
    expect(
      (
        await postReceipts(
          new Request("http://localhost/api/expenses/receipts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({}),
          })
        )
      ).status
    ).toBe(400);
    expect(
      (
        await postAdvances(
          new Request("http://localhost/api/expenses/advances", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "invalid" }),
          })
        )
      ).status
    ).toBe(400);
    expect(
      (
        await postReimbursements(
          new Request("http://localhost/api/expenses/reimbursements", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "process", allocations: [] }),
          })
        )
      ).status
    ).toBe(400);
  });
});
