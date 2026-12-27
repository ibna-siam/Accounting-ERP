import "server-only";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  accounts,
  employeeCompensation,
  employeeExpenseProfiles,
  journalEntries,
  journalLines,
  payrollComponents,
  payrollPayslips,
  payrollRuns,
  payrollSettings,
  type PayrollComponentType,
  type PayrollFrequency,
  type PayrollRunStatus,
} from "@/lib/db/schema";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { AccountingPostingService } from "@/server/accounting/posting-service";
import { recordAuditEvent } from "@/server/audit/service";
import { withTransaction } from "@/server/transactions/with-transaction";
import { assertValidPayrollRunTransition, calculateEmployeePayslip } from "./engine";

export async function getOrInitPayrollSettings(companyId: string) {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(payrollSettings)
    .where(eq(payrollSettings.companyId, companyId));
  if (existing) return existing;

  const [created] = await db.insert(payrollSettings).values({ companyId }).returning();
  return created;
}

export async function updatePayrollSettings(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  defaultFrequency?: PayrollFrequency;
  salaryExpenseAccountId?: string | null;
  salaryPayableAccountId?: string | null;
  taxPayableAccountId?: string | null;
  employerContributionExpenseAccountId?: string | null;
  employerContributionPayableAccountId?: string | null;
  allowSelfApproval?: boolean;
}) {
  const current = await getOrInitPayrollSettings(params.companyId);
  const [updated] = await getDb()
    .update(payrollSettings)
    .set({
      ...(params.defaultFrequency ? { defaultFrequency: params.defaultFrequency } : {}),
      ...(params.salaryExpenseAccountId !== undefined
        ? { salaryExpenseAccountId: params.salaryExpenseAccountId }
        : {}),
      ...(params.salaryPayableAccountId !== undefined
        ? { salaryPayableAccountId: params.salaryPayableAccountId }
        : {}),
      ...(params.taxPayableAccountId !== undefined
        ? { taxPayableAccountId: params.taxPayableAccountId }
        : {}),
      ...(params.employerContributionExpenseAccountId !== undefined
        ? { employerContributionExpenseAccountId: params.employerContributionExpenseAccountId }
        : {}),
      ...(params.employerContributionPayableAccountId !== undefined
        ? { employerContributionPayableAccountId: params.employerContributionPayableAccountId }
        : {}),
      ...(params.allowSelfApproval !== undefined
        ? { allowSelfApproval: params.allowSelfApproval }
        : {}),
      updatedAt: new Date(),
    })
    .where(eq(payrollSettings.id, current.id))
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "payroll.settings_updated",
    targetType: "payroll_settings",
    targetId: updated.id,
  });

  return updated;
}

export async function listPayrollOverview(companyId: string) {
  const db = getDb();
  const [settings, components, compensations, runs, payslips, employees] = await Promise.all([
    getOrInitPayrollSettings(companyId),
    db
      .select()
      .from(payrollComponents)
      .where(eq(payrollComponents.companyId, companyId))
      .orderBy(asc(payrollComponents.code)),
    db
      .select({
        compensation: employeeCompensation,
        employeeName: employeeExpenseProfiles.displayName,
        employeeNumber: employeeExpenseProfiles.employeeNumber,
      })
      .from(employeeCompensation)
      .innerJoin(
        employeeExpenseProfiles,
        eq(employeeCompensation.employeeProfileId, employeeExpenseProfiles.id)
      )
      .where(eq(employeeCompensation.companyId, companyId))
      .orderBy(desc(employeeCompensation.effectiveFrom)),
    db
      .select()
      .from(payrollRuns)
      .where(eq(payrollRuns.companyId, companyId))
      .orderBy(desc(payrollRuns.periodEnd)),
    db
      .select({
        payslip: payrollPayslips,
        employeeName: employeeExpenseProfiles.displayName,
        employeeNumber: employeeExpenseProfiles.employeeNumber,
        runNumber: payrollRuns.runNumber,
        periodKey: payrollRuns.periodKey,
      })
      .from(payrollPayslips)
      .innerJoin(
        employeeExpenseProfiles,
        eq(payrollPayslips.employeeProfileId, employeeExpenseProfiles.id)
      )
      .innerJoin(payrollRuns, eq(payrollPayslips.payrollRunId, payrollRuns.id))
      .where(eq(payrollPayslips.companyId, companyId))
      .orderBy(desc(payrollPayslips.createdAt))
      .limit(200),
    db
      .select({
        id: employeeExpenseProfiles.id,
        employeeNumber: employeeExpenseProfiles.employeeNumber,
        displayName: employeeExpenseProfiles.displayName,
        status: employeeExpenseProfiles.status,
      })
      .from(employeeExpenseProfiles)
      .where(eq(employeeExpenseProfiles.companyId, companyId))
      .orderBy(asc(employeeExpenseProfiles.employeeNumber)),
  ]);

  let glSalaryPayable = toDecimal(0);
  if (settings.salaryPayableAccountId) {
    const [sum] = await db
      .select({
        debits: sql<string>`COALESCE(SUM(${journalLines.debitAmount}), 0)`,
        credits: sql<string>`COALESCE(SUM(${journalLines.creditAmount}), 0)`,
      })
      .from(journalLines)
      .innerJoin(journalEntries, eq(journalLines.journalEntryId, journalEntries.id))
      .where(
        and(
          eq(journalEntries.companyId, companyId),
          inArray(journalEntries.status, ["POSTED", "REVERSED"]),
          eq(journalLines.accountId, settings.salaryPayableAccountId)
        )
      );
    glSalaryPayable = toDecimal(sum?.credits ?? 0).minus(toDecimal(sum?.debits ?? 0));
  }

  return {
    settings,
    components,
    compensations,
    runs,
    payslips,
    employees,
    reconciliation: {
      glSalaryPayable: toFixedMoney4(glSalaryPayable),
      unpaidFinalizedNetPay: toFixedMoney4(
        runs
          .filter((r) => r.status === "FINALIZED")
          .reduce((acc, r) => acc.plus(toDecimal(r.totalNetPay)), toDecimal(0))
      ),
    },
  };
}

export async function createPayrollComponent(params: {
  companyId: string;
  code: string;
  name: string;
  componentType: PayrollComponentType;
  calculationMode?: "FIXED" | "PERCENT_OF_BASIC";
  defaultValue?: string | number;
  glAccountId?: string | null;
}) {
  const code = params.code.trim().toUpperCase();
  const [created] = await getDb()
    .insert(payrollComponents)
    .values({
      companyId: params.companyId,
      code,
      name: params.name.trim(),
      componentType: params.componentType,
      calculationMode: params.calculationMode ?? "FIXED",
      defaultValue: toFixedMoney4(params.defaultValue ?? 0),
      glAccountId: params.glAccountId ?? null,
    })
    .returning();
  return created;
}

export async function upsertEmployeeCompensation(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  employeeProfileId: string;
  effectiveFrom: string;
  payFrequency?: PayrollFrequency;
  currencyCode?: string;
  basicSalary: string | number;
  allowancesAmount?: string | number;
  deductionsAmount?: string | number;
  taxWithholdingPercent?: string | number;
  employerContributionPercent?: string | number;
}) {
  const db = getDb();
  const [emp] = await db
    .select()
    .from(employeeExpenseProfiles)
    .where(
      and(
        eq(employeeExpenseProfiles.id, params.employeeProfileId),
        eq(employeeExpenseProfiles.companyId, params.companyId)
      )
    );
  if (!emp) throw new ValidationError("Employee profile not found in this company.");

  // Validate math deterministically
  calculateEmployeePayslip(params);

  const [created] = await db
    .insert(employeeCompensation)
    .values({
      companyId: params.companyId,
      employeeProfileId: emp.id,
      effectiveFrom: params.effectiveFrom,
      payFrequency: params.payFrequency ?? "MONTHLY",
      currencyCode: (params.currencyCode ?? emp.defaultCurrency).toUpperCase(),
      basicSalary: toFixedMoney4(params.basicSalary),
      allowancesAmount: toFixedMoney4(params.allowancesAmount ?? 0),
      deductionsAmount: toFixedMoney4(params.deductionsAmount ?? 0),
      taxWithholdingPercent: toDecimal(params.taxWithholdingPercent ?? 0).toFixed(4),
      employerContributionPercent: toDecimal(params.employerContributionPercent ?? 0).toFixed(4),
      createdByUserId: params.actorUserId,
    })
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "payroll.compensation_configured",
    targetType: "employee_compensation",
    targetId: created.id,
    metadata: { employeeProfileId: emp.id, effectiveFrom: created.effectiveFrom },
  });

  return created;
}

export async function createAndCalculatePayrollRun(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  periodKey: string;
  periodStart: string;
  periodEnd: string;
  payDate: string;
}) {
  const db = getDb();
  const [dup] = await db
    .select()
    .from(payrollRuns)
    .where(
      and(
        eq(payrollRuns.companyId, params.companyId),
        eq(payrollRuns.periodKey, params.periodKey.trim().toUpperCase())
      )
    );
  if (dup) throw new ConflictError(`Payroll run for period ${params.periodKey} already exists.`);

  const comps = await db
    .select()
    .from(employeeCompensation)
    .where(
      and(
        eq(employeeCompensation.companyId, params.companyId),
        eq(employeeCompensation.isActive, true)
      )
    )
    .orderBy(desc(employeeCompensation.effectiveFrom));

  // Latest effective compensation per employee on or before periodEnd
  const latestByEmp = new Map<string, typeof employeeCompensation.$inferSelect>();
  for (const c of comps) {
    if (c.effectiveFrom <= params.periodEnd && !latestByEmp.has(c.employeeProfileId)) {
      latestByEmp.set(c.employeeProfileId, c);
    }
  }
  if (latestByEmp.size === 0) {
    throw new ValidationError("No active employee compensation records found for this period.");
  }

  let totalGross = toDecimal(0);
  let totalDeductions = toDecimal(0);
  let totalTaxWithheld = toDecimal(0);
  let totalNetPay = toDecimal(0);
  let totalEmployerContributions = toDecimal(0);

  const computedSlips = Array.from(latestByEmp.values()).map((c) => {
    const calc = calculateEmployeePayslip({
      basicSalary: c.basicSalary,
      allowancesAmount: c.allowancesAmount,
      deductionsAmount: c.deductionsAmount,
      taxWithholdingPercent: c.taxWithholdingPercent,
      employerContributionPercent: c.employerContributionPercent,
    });
    totalGross = totalGross.plus(toDecimal(calc.grossPay));
    totalDeductions = totalDeductions.plus(toDecimal(calc.deductionsAmount));
    totalTaxWithheld = totalTaxWithheld.plus(toDecimal(calc.taxWithheld));
    totalNetPay = totalNetPay.plus(toDecimal(calc.netPay));
    totalEmployerContributions = totalEmployerContributions.plus(
      toDecimal(calc.employerContribution)
    );
    return { employeeProfileId: c.employeeProfileId, calc };
  });

  return withTransaction(async (tx) => {
    const settings = await getOrInitPayrollSettings(params.companyId);
    const runNumber = `${settings.runPrefix}${String(settings.nextRunNumber).padStart(4, "0")}`;
    await tx
      .update(payrollSettings)
      .set({ nextRunNumber: settings.nextRunNumber + 1, updatedAt: new Date() })
      .where(eq(payrollSettings.id, settings.id));

    const [run] = await tx
      .insert(payrollRuns)
      .values({
        companyId: params.companyId,
        runNumber,
        periodKey: params.periodKey.trim().toUpperCase(),
        periodStart: params.periodStart,
        periodEnd: params.periodEnd,
        payDate: params.payDate,
        totalGross: toFixedMoney4(totalGross),
        totalDeductions: toFixedMoney4(totalDeductions),
        totalTaxWithheld: toFixedMoney4(totalTaxWithheld),
        totalNetPay: toFixedMoney4(totalNetPay),
        totalEmployerContributions: toFixedMoney4(totalEmployerContributions),
        employeeCount: computedSlips.length,
        status: "CALCULATED",
        createdByUserId: params.actorUserId,
      })
      .returning();

    await tx.insert(payrollPayslips).values(
      computedSlips.map((s) => ({
        companyId: params.companyId,
        payrollRunId: run.id,
        employeeProfileId: s.employeeProfileId,
        basicSalary: s.calc.basicSalary,
        allowancesAmount: s.calc.allowancesAmount,
        grossPay: s.calc.grossPay,
        deductionsAmount: s.calc.deductionsAmount,
        taxWithheld: s.calc.taxWithheld,
        netPay: s.calc.netPay,
        employerContribution: s.calc.employerContribution,
        breakdown: {
          note: "Calculated internal payroll — not legally verified or government-filed.",
        },
      }))
    );

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "payroll.run_calculated",
        targetType: "payroll_run",
        targetId: run.id,
        metadata: { runNumber, employeeCount: computedSlips.length, totalGross: run.totalGross },
      },
      tx
    );

    return run;
  });
}

export async function transitionPayrollRun(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  runId: string;
  action: "approve" | "finalize" | "pay" | "reverse" | "cancel";
  cashBankAccountId?: string;
  idempotencyKey?: string;
  reason?: string;
}) {
  const db = getDb();
  const [run] = await db
    .select()
    .from(payrollRuns)
    .where(and(eq(payrollRuns.id, params.runId), eq(payrollRuns.companyId, params.companyId)));
  if (!run) throw new NotFoundError("Payroll run not found.");

  const settings = await getOrInitPayrollSettings(params.companyId);

  if (params.action === "approve") {
    if (!settings.allowSelfApproval && run.createdByUserId === params.actorUserId) {
      throw new ConflictError("Separation of duties: creator cannot approve their own payroll run.");
    }
    assertValidPayrollRunTransition(run.status as PayrollRunStatus, "APPROVED");
    const [updated] = await db
      .update(payrollRuns)
      .set({ status: "APPROVED", approvedByUserId: params.actorUserId, updatedAt: new Date() })
      .where(eq(payrollRuns.id, run.id))
      .returning();
    return updated;
  }

  if (params.action === "cancel") {
    assertValidPayrollRunTransition(run.status as PayrollRunStatus, "CANCELLED");
    const [updated] = await db
      .update(payrollRuns)
      .set({ status: "CANCELLED", updatedAt: new Date() })
      .where(eq(payrollRuns.id, run.id))
      .returning();
    return updated;
  }

  if (params.action === "finalize") {
    assertValidPayrollRunTransition(run.status as PayrollRunStatus, "FINALIZED");
    if (!settings.salaryExpenseAccountId || !settings.salaryPayableAccountId) {
      throw new ValidationError(
        "Configure Salary Expense and Salary Payable accounts in Payroll Settings before finalizing."
      );
    }

    const gross = toDecimal(run.totalGross);
    const net = toDecimal(run.totalNetPay);
    const tax = toDecimal(run.totalTaxWithheld);
    const otherDed = toDecimal(run.totalDeductions);
    const empContrib = toDecimal(run.totalEmployerContributions);

    const lines: Array<{
      accountId: string;
      description: string;
      debitAmount: string;
      creditAmount: string;
    }> = [
      {
        accountId: settings.salaryExpenseAccountId,
        description: `Gross Salaries — ${run.runNumber}`,
        debitAmount: toFixedMoney4(gross),
        creditAmount: "0.0000",
      },
      {
        accountId: settings.salaryPayableAccountId,
        description: `Net Salaries Payable — ${run.runNumber}`,
        debitAmount: "0.0000",
        creditAmount: toFixedMoney4(net.plus(otherDed)),
      },
    ];

    if (tax.gt(0)) {
      if (!settings.taxPayableAccountId) {
        throw new ValidationError("Configure Payroll Tax Payable account before finalizing.");
      }
      lines.push({
        accountId: settings.taxPayableAccountId,
        description: `Payroll Tax Withheld — ${run.runNumber}`,
        debitAmount: "0.0000",
        creditAmount: toFixedMoney4(tax),
      });
    }

    if (
      empContrib.gt(0) &&
      settings.employerContributionExpenseAccountId &&
      settings.employerContributionPayableAccountId
    ) {
      lines.push(
        {
          accountId: settings.employerContributionExpenseAccountId,
          description: `Employer Contributions — ${run.runNumber}`,
          debitAmount: toFixedMoney4(empContrib),
          creditAmount: "0.0000",
        },
        {
          accountId: settings.employerContributionPayableAccountId,
          description: `Employer Contributions Payable — ${run.runNumber}`,
          debitAmount: "0.0000",
          creditAmount: toFixedMoney4(empContrib),
        }
      );
    }

    const posted = await AccountingPostingService.postJournal({
      organizationId: params.organizationId,
      companyId: params.companyId,
      idempotencyKey: `payroll-fin-${params.idempotencyKey ?? run.id}`,
      directInput: {
        transactionDate: run.payDate,
        referenceNumber: run.runNumber,
        description: `Payroll Run ${run.runNumber} (${run.periodKey})`,
        sourceType: "SYSTEM",
        sourceId: run.id,
        currencyCode: run.currencyCode,
        lines,
      },
    });

    const [updated] = await db
      .update(payrollRuns)
      .set({
        status: "FINALIZED",
        journalEntryId: posted.id,
        finalizedByUserId: params.actorUserId,
        finalizedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(payrollRuns.id, run.id))
      .returning();

    return updated;
  }

  if (params.action === "pay") {
    assertValidPayrollRunTransition(run.status as PayrollRunStatus, "PAID");
    if (!params.cashBankAccountId || !settings.salaryPayableAccountId) {
      throw new ValidationError("cashBankAccountId and Salary Payable account are required.");
    }
    const [bank] = await db
      .select()
      .from(accounts)
      .where(
        and(eq(accounts.id, params.cashBankAccountId), eq(accounts.companyId, params.companyId))
      );
    if (!bank || bank.category !== "ASSET" || !bank.isPostable) {
      throw new ValidationError("Invalid Cash/Bank account.");
    }
    const payout = toFixedMoney4(toDecimal(run.totalNetPay).plus(toDecimal(run.totalDeductions)));
    const paidJe = await AccountingPostingService.postJournal({
      organizationId: params.organizationId,
      companyId: params.companyId,
      idempotencyKey: `payroll-pay-${params.idempotencyKey ?? run.id}`,
      directInput: {
        transactionDate: run.payDate,
        referenceNumber: `${run.runNumber}-PAY`,
        description: `Payroll Disbursement ${run.runNumber}`,
        sourceType: "SYSTEM",
        sourceId: run.id,
        currencyCode: run.currencyCode,
        lines: [
          {
            accountId: settings.salaryPayableAccountId,
            description: `Clear Salary Payable — ${run.runNumber}`,
            debitAmount: payout,
            creditAmount: "0.0000",
          },
          {
            accountId: bank.id,
            description: `Payroll Bank Disbursement — ${run.runNumber}`,
            debitAmount: "0.0000",
            creditAmount: payout,
          },
        ],
      },
    });
    const [updated] = await db
      .update(payrollRuns)
      .set({ status: "PAID", paymentJournalEntryId: paidJe.id, updatedAt: new Date() })
      .where(eq(payrollRuns.id, run.id))
      .returning();
    return updated;
  }

  // reverse
  assertValidPayrollRunTransition(run.status as PayrollRunStatus, "REVERSED");
  if (!run.journalEntryId) throw new ValidationError("No posted journal entry to reverse.");
  const rev = await AccountingPostingService.reverseJournal({
    organizationId: params.organizationId,
    companyId: params.companyId,
    journalEntryId: run.journalEntryId,
    reversalDate: new Date().toISOString().slice(0, 10),
    reversalReason: params.reason ?? `Reversal of ${run.runNumber}`,
    idempotencyKey: `payroll-rev-${params.idempotencyKey ?? run.id}`,
  });
  const [updated] = await db
    .update(payrollRuns)
    .set({ status: "REVERSED", reversalJournalEntryId: rev.id, updatedAt: new Date() })
    .where(eq(payrollRuns.id, run.id))
    .returning();
  return updated;
}
