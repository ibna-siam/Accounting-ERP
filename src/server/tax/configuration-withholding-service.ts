import "server-only";
import { and, asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  accounts,
  contacts,
  taxCodes,
  taxJurisdictions,
  withholdingTaxCodes,
  withholdingTaxTransactions,
  type TaxApplicability,
  type TaxCodeCategory,
  type TaxRegistrationType,
  type TaxReportingFrequency,
  type TaxTreatment,
  type WithholdingCategory,
} from "@/lib/db/schema";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { AccountingPostingService } from "@/server/accounting/posting-service";
import { recordAuditEvent } from "@/server/audit/service";
import { calculateWithholdingTax, isTaxEffectiveOnDate } from "./engine";

async function validateCompanyTaxAccount(params: {
  companyId: string;
  accountId?: string | null;
  label: string;
}) {
  if (!params.accountId) return null;
  const [acc] = await getDb()
    .select()
    .from(accounts)
    .where(and(eq(accounts.id, params.accountId), eq(accounts.companyId, params.companyId)));
  if (!acc || acc.status !== "ACTIVE" || !acc.isPostable) {
    throw new ValidationError(`${params.label} must be an active, postable account in this company.`);
  }
  return acc;
}

export function maskTaxId(taxId: string | null | undefined): string | null {
  if (!taxId) return null;
  const clean = taxId.trim();
  if (clean.length <= 4) return "****";
  return `${"*".repeat(clean.length - 4)}${clean.slice(-4)}`;
}

export async function listTaxJurisdictions(companyId: string) {
  const rows = await getDb()
    .select()
    .from(taxJurisdictions)
    .where(eq(taxJurisdictions.companyId, companyId))
    .orderBy(asc(taxJurisdictions.code));

  return rows.map((r) => ({
    ...r,
    maskedTaxIdNumber: maskTaxId(r.taxIdNumber),
  }));
}

export async function createTaxJurisdiction(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  code: string;
  name: string;
  countryCode: string;
  regionName?: string | null;
  authorityName: string;
  registrationType: TaxRegistrationType;
  taxIdNumber?: string | null;
  registrationNumber?: string | null;
  effectiveFrom: string;
  effectiveTo?: string | null;
  reportingFrequency: TaxReportingFrequency;
  currencyCode?: string;
  outputTaxAccountId?: string | null;
  inputTaxAccountId?: string | null;
  withholdingPayableAccountId?: string | null;
  withholdingReceivableAccountId?: string | null;
}) {
  const code = params.code.trim().toUpperCase();
  if (params.effectiveTo && params.effectiveTo < params.effectiveFrom) {
    throw new ValidationError("Jurisdiction expiry date cannot be earlier than effective date.");
  }

  await Promise.all([
    validateCompanyTaxAccount({
      companyId: params.companyId,
      accountId: params.outputTaxAccountId,
      label: "Output Tax Account",
    }),
    validateCompanyTaxAccount({
      companyId: params.companyId,
      accountId: params.inputTaxAccountId,
      label: "Input Tax Account",
    }),
    validateCompanyTaxAccount({
      companyId: params.companyId,
      accountId: params.withholdingPayableAccountId,
      label: "Withholding Payable Account",
    }),
    validateCompanyTaxAccount({
      companyId: params.companyId,
      accountId: params.withholdingReceivableAccountId,
      label: "Withholding Receivable Account",
    }),
  ]);

  const [existing] = await getDb()
    .select()
    .from(taxJurisdictions)
    .where(and(eq(taxJurisdictions.companyId, params.companyId), eq(taxJurisdictions.code, code)));
  if (existing) throw new ConflictError(`Tax jurisdiction ${code} already exists.`);

  const [created] = await getDb()
    .insert(taxJurisdictions)
    .values({
      companyId: params.companyId,
      code,
      name: params.name.trim(),
      countryCode: params.countryCode.trim().toUpperCase(),
      regionName: params.regionName ?? null,
      authorityName: params.authorityName.trim(),
      registrationType: params.registrationType,
      taxIdNumber: params.taxIdNumber ?? null,
      registrationNumber: params.registrationNumber ?? null,
      effectiveFrom: params.effectiveFrom,
      effectiveTo: params.effectiveTo ?? null,
      reportingFrequency: params.reportingFrequency,
      currencyCode: (params.currencyCode ?? "USD").toUpperCase(),
      outputTaxAccountId: params.outputTaxAccountId ?? null,
      inputTaxAccountId: params.inputTaxAccountId ?? null,
      withholdingPayableAccountId: params.withholdingPayableAccountId ?? null,
      withholdingReceivableAccountId: params.withholdingReceivableAccountId ?? null,
      createdByUserId: params.actorUserId,
    })
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "tax.jurisdiction_created",
    targetType: "tax_jurisdiction",
    targetId: created.id,
    metadata: { code: created.code, registrationType: created.registrationType },
  });

  return { ...created, maskedTaxIdNumber: maskTaxId(created.taxIdNumber) };
}

export async function listTaxCodes(companyId: string) {
  return getDb()
    .select()
    .from(taxCodes)
    .where(eq(taxCodes.companyId, companyId))
    .orderBy(asc(taxCodes.code), desc(taxCodes.effectiveFrom));
}

export async function createTaxCode(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  jurisdictionId?: string | null;
  code: string;
  name: string;
  category: TaxCodeCategory;
  applicability: TaxApplicability;
  defaultTreatment: TaxTreatment;
  ratePercent: string | number;
  recoverablePercent?: string | number;
  exemptionReason?: string | null;
  effectiveFrom: string;
  effectiveTo?: string | null;
  outputTaxAccountId?: string | null;
  inputTaxAccountId?: string | null;
  nonRecoverableExpenseAccountId?: string | null;
}) {
  const code = params.code.trim().toUpperCase();
  if (params.effectiveTo && params.effectiveTo < params.effectiveFrom) {
    throw new ValidationError("Tax code expiry date cannot be earlier than effective date.");
  }

  const rate = toDecimal(params.ratePercent);
  const recov = toDecimal(params.recoverablePercent ?? 100);
  if (rate.isNegative() || rate.gt(100)) {
    throw new ValidationError("Tax rate must be between 0% and 100%.");
  }
  if (recov.isNegative() || recov.gt(100)) {
    throw new ValidationError("Recoverable percent must be between 0% and 100%.");
  }
  if (
    (params.category === "ZERO_RATED" ||
      params.category === "EXEMPT" ||
      params.category === "OUT_OF_SCOPE") &&
    rate.gt(0)
  ) {
    throw new ValidationError(`${params.category} tax codes must have a 0% tax rate.`);
  }

  await Promise.all([
    validateCompanyTaxAccount({
      companyId: params.companyId,
      accountId: params.outputTaxAccountId,
      label: "Output Tax Account",
    }),
    validateCompanyTaxAccount({
      companyId: params.companyId,
      accountId: params.inputTaxAccountId,
      label: "Input Tax Account",
    }),
    validateCompanyTaxAccount({
      companyId: params.companyId,
      accountId: params.nonRecoverableExpenseAccountId,
      label: "Non-Recoverable Expense Account",
    }),
  ]);

  const [created] = await getDb()
    .insert(taxCodes)
    .values({
      companyId: params.companyId,
      jurisdictionId: params.jurisdictionId ?? null,
      code,
      name: params.name.trim(),
      category: params.category,
      applicability: params.applicability,
      defaultTreatment: params.defaultTreatment,
      ratePercent: rate.toFixed(4),
      recoverablePercent: recov.toFixed(4),
      exemptionReason: params.exemptionReason ?? null,
      effectiveFrom: params.effectiveFrom,
      effectiveTo: params.effectiveTo ?? null,
      outputTaxAccountId: params.outputTaxAccountId ?? null,
      inputTaxAccountId: params.inputTaxAccountId ?? null,
      nonRecoverableExpenseAccountId: params.nonRecoverableExpenseAccountId ?? null,
      createdByUserId: params.actorUserId,
    })
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "tax.code_created",
    targetType: "tax_code",
    targetId: created.id,
    metadata: { code: created.code, ratePercent: created.ratePercent, effectiveFrom: created.effectiveFrom },
  });

  return created;
}

export async function listWithholdingCodes(companyId: string) {
  return getDb()
    .select()
    .from(withholdingTaxCodes)
    .where(eq(withholdingTaxCodes.companyId, companyId))
    .orderBy(asc(withholdingTaxCodes.code));
}

export async function createWithholdingCode(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  jurisdictionId?: string | null;
  code: string;
  name: string;
  category: WithholdingCategory;
  ratePercent: string | number;
  effectiveFrom: string;
  effectiveTo?: string | null;
  payableAccountId?: string | null;
  receivableAccountId?: string | null;
}) {
  const code = params.code.trim().toUpperCase();
  const rate = toDecimal(params.ratePercent);
  if (rate.lte(0) || rate.gt(100)) {
    throw new ValidationError("Withholding rate must be > 0% and <= 100%.");
  }

  await Promise.all([
    validateCompanyTaxAccount({
      companyId: params.companyId,
      accountId: params.payableAccountId,
      label: "Withholding Payable Account",
    }),
    validateCompanyTaxAccount({
      companyId: params.companyId,
      accountId: params.receivableAccountId,
      label: "Withholding Receivable Account",
    }),
  ]);

  const [created] = await getDb()
    .insert(withholdingTaxCodes)
    .values({
      companyId: params.companyId,
      jurisdictionId: params.jurisdictionId ?? null,
      code,
      name: params.name.trim(),
      category: params.category,
      ratePercent: rate.toFixed(4),
      effectiveFrom: params.effectiveFrom,
      effectiveTo: params.effectiveTo ?? null,
      payableAccountId: params.payableAccountId ?? null,
      receivableAccountId: params.receivableAccountId ?? null,
    })
    .returning();

  return created;
}

export async function listWithholdingTransactions(companyId: string) {
  return getDb()
    .select({
      transaction: withholdingTaxTransactions,
      whtCode: withholdingTaxCodes.code,
      contactName: contacts.displayName,
    })
    .from(withholdingTaxTransactions)
    .innerJoin(withholdingTaxCodes, eq(withholdingTaxTransactions.whtCodeId, withholdingTaxCodes.id))
    .innerJoin(contacts, eq(withholdingTaxTransactions.contactId, contacts.id))
    .where(eq(withholdingTaxTransactions.companyId, companyId))
    .orderBy(desc(withholdingTaxTransactions.transactionDate));
}

export async function recordWithholdingTransaction(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  whtCodeId: string;
  direction: "PAYABLE" | "RECEIVABLE";
  contactId: string;
  offsetAccountId: string;
  sourceType?: string;
  sourceId?: string | null;
  certificateNumber?: string | null;
  transactionDate: string;
  grossAmount: string | number;
  idempotencyKey: string;
}) {
  const db = getDb();
  const [existingIdem] = await db
    .select()
    .from(withholdingTaxTransactions)
    .where(
      and(
        eq(withholdingTaxTransactions.companyId, params.companyId),
        eq(withholdingTaxTransactions.idempotencyKey, params.idempotencyKey)
      )
    );
  if (existingIdem) return existingIdem;

  const [[wht], [contact]] = await Promise.all([
    db
      .select()
      .from(withholdingTaxCodes)
      .where(
        and(
          eq(withholdingTaxCodes.id, params.whtCodeId),
          eq(withholdingTaxCodes.companyId, params.companyId)
        )
      ),
    db
      .select()
      .from(contacts)
      .where(and(eq(contacts.id, params.contactId), eq(contacts.companyId, params.companyId))),
  ]);

  if (!wht || !wht.isActive) throw new NotFoundError("Withholding tax code not found or inactive.");
  if (!contact) throw new ValidationError("Contact does not belong to this company.");
  if (
    !isTaxEffectiveOnDate({
      effectiveFrom: wht.effectiveFrom,
      effectiveTo: wht.effectiveTo,
      transactionDate: params.transactionDate,
    })
  ) {
    throw new ValidationError(`Withholding code ${wht.code} is not effective on ${params.transactionDate}.`);
  }

  const calc = calculateWithholdingTax({
    grossAmount: params.grossAmount,
    ratePercent: wht.ratePercent,
  });

  const whtAccountId =
    params.direction === "PAYABLE" ? wht.payableAccountId : wht.receivableAccountId;
  if (!whtAccountId) {
    throw new ValidationError(`Withholding ${params.direction} account is not configured on ${wht.code}.`);
  }

  // Post balanced GL entry via AccountingPostingService
  const lines =
    params.direction === "PAYABLE"
      ? [
          {
            accountId: params.offsetAccountId,
            description: `WHT deduction (${wht.code})`,
            debitAmount: calc.withheldAmount,
            creditAmount: "0.0000",
          },
          {
            accountId: whtAccountId,
            description: `WHT payable (${wht.code})`,
            debitAmount: "0.0000",
            creditAmount: calc.withheldAmount,
          },
        ]
      : [
          {
            accountId: whtAccountId,
            description: `WHT receivable (${wht.code})`,
            debitAmount: calc.withheldAmount,
            creditAmount: "0.0000",
          },
          {
            accountId: params.offsetAccountId,
            description: `Customer WHT credit (${wht.code})`,
            debitAmount: "0.0000",
            creditAmount: calc.withheldAmount,
          },
        ];

  const posted = await AccountingPostingService.postJournal({
    organizationId: params.organizationId,
    companyId: params.companyId,
    idempotencyKey: `wht-je-${params.idempotencyKey}`,
    directInput: {
      transactionDate: params.transactionDate,
      referenceNumber: params.certificateNumber ?? `WHT-${wht.code}`,
      description: `Withholding Tax (${wht.code}) — ${contact.displayName}`,
      sourceType: "SYSTEM",
      lines,
    },
  });

  const [created] = await db
    .insert(withholdingTaxTransactions)
    .values({
      companyId: params.companyId,
      whtCodeId: wht.id,
      direction: params.direction,
      contactId: contact.id,
      sourceType: params.sourceType ?? "MANUAL",
      sourceId: params.sourceId ?? null,
      certificateNumber: params.certificateNumber ?? null,
      transactionDate: params.transactionDate,
      grossAmount: calc.grossAmount,
      withheldAmount: calc.withheldAmount,
      settledAmount: "0.0000",
      status: "DEDUCTED",
      journalEntryId: posted.id,
      idempotencyKey: params.idempotencyKey,
      createdByUserId: params.actorUserId,
    })
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "tax.withholding_recorded",
    targetType: "withholding_tax_transaction",
    targetId: created.id,
    metadata: { code: wht.code, withheldAmount: toFixedMoney4(calc.withheldAmount) },
  });

  return created;
}
