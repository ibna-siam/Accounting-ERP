import "server-only";
import { and, asc, desc, eq, lte } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  accounts,
  currencies,
  exchangeRates,
  fxRevaluations,
  type ExchangeRateType,
} from "@/lib/db/schema";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { ConflictError, ValidationError } from "@/lib/errors";
import { AccountingPostingService } from "@/server/accounting/posting-service";
import { recordAuditEvent } from "@/server/audit/service";
import { calculateUnrealizedFxRevaluation } from "./engine";

export async function listMultiCurrencyOverview(companyId: string) {
  const db = getDb();
  const [currencyList, rateList, revaluationList] = await Promise.all([
    db.select().from(currencies).where(eq(currencies.companyId, companyId)).orderBy(asc(currencies.code)),
    db
      .select()
      .from(exchangeRates)
      .where(eq(exchangeRates.companyId, companyId))
      .orderBy(desc(exchangeRates.effectiveDate), asc(exchangeRates.fromCurrency))
      .limit(200),
    db
      .select()
      .from(fxRevaluations)
      .where(eq(fxRevaluations.companyId, companyId))
      .orderBy(desc(fxRevaluations.periodEndDate))
      .limit(100),
  ]);

  return {
    currencies: currencyList,
    exchangeRates: rateList,
    revaluations: revaluationList,
  };
}

export async function upsertCurrency(params: {
  companyId: string;
  code: string;
  name: string;
  symbol?: string;
  decimalPlaces?: number;
  isBaseCurrency?: boolean;
  isFunctionalCurrency?: boolean;
}) {
  const code = params.code.trim().toUpperCase();
  if (code.length !== 3) throw new ValidationError("ISO currency code must be 3 characters.");
  const [created] = await getDb()
    .insert(currencies)
    .values({
      companyId: params.companyId,
      code,
      name: params.name.trim(),
      symbol: params.symbol?.trim() ?? code,
      decimalPlaces: params.decimalPlaces ?? 2,
      isBaseCurrency: params.isBaseCurrency ?? false,
      isFunctionalCurrency: params.isFunctionalCurrency ?? false,
    })
    .onConflictDoNothing()
    .returning();
  return created ?? null;
}

export async function addExchangeRate(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  fromCurrency: string;
  toCurrency: string;
  rateType: ExchangeRateType;
  rate: string | number;
  effectiveDate: string;
  source?: string;
}) {
  const from = params.fromCurrency.trim().toUpperCase();
  const to = params.toCurrency.trim().toUpperCase();
  if (from === to) throw new ValidationError("fromCurrency and toCurrency must differ.");
  const rateDec = toDecimal(params.rate);
  if (rateDec.lte(0)) throw new ValidationError("Exchange rate must be greater than zero.");

  const [created] = await getDb()
    .insert(exchangeRates)
    .values({
      companyId: params.companyId,
      fromCurrency: from,
      toCurrency: to,
      rateType: params.rateType,
      rate: rateDec.toFixed(8),
      effectiveDate: params.effectiveDate,
      source: params.source ?? "MANUAL",
      createdByUserId: params.actorUserId,
    })
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "currency.exchange_rate_added",
    targetType: "exchange_rate",
    targetId: created.id,
    metadata: { pair: `${from}/${to}`, rateType: created.rateType, rate: created.rate },
  });

  return created;
}

export async function getEffectiveExchangeRate(params: {
  companyId: string;
  fromCurrency: string;
  toCurrency: string;
  rateType?: ExchangeRateType;
  asOfDate: string;
}) {
  const from = params.fromCurrency.trim().toUpperCase();
  const to = params.toCurrency.trim().toUpperCase();
  if (from === to) return "1.00000000";

  const [row] = await getDb()
    .select()
    .from(exchangeRates)
    .where(
      and(
        eq(exchangeRates.companyId, params.companyId),
        eq(exchangeRates.fromCurrency, from),
        eq(exchangeRates.toCurrency, to),
        lte(exchangeRates.effectiveDate, params.asOfDate),
        ...(params.rateType ? [eq(exchangeRates.rateType, params.rateType)] : [])
      )
    )
    .orderBy(desc(exchangeRates.effectiveDate))
    .limit(1);

  return row?.rate ?? null;
}

export async function runFxRevaluation(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  periodEndDate: string;
  accountId: string;
  fxGainLossAccountId: string;
  foreignCurrency: string;
  functionalCurrency: string;
  foreignBalance: string | number;
  carryingFunctionalAmount: string | number;
  closingRate: string | number;
}) {
  const db = getDb();
  const from = params.foreignCurrency.trim().toUpperCase();
  const to = params.functionalCurrency.trim().toUpperCase();
  const revKey = `${params.periodEndDate}:${params.accountId}:${from}`;

  const [dup] = await db
    .select()
    .from(fxRevaluations)
    .where(
      and(eq(fxRevaluations.companyId, params.companyId), eq(fxRevaluations.revaluationKey, revKey))
    );
  if (dup) {
    throw new ConflictError(`FX revaluation ${revKey} has already been posted.`);
  }

  const [[targetAcc], [gainLossAcc]] = await Promise.all([
    db
      .select()
      .from(accounts)
      .where(and(eq(accounts.id, params.accountId), eq(accounts.companyId, params.companyId))),
    db
      .select()
      .from(accounts)
      .where(
        and(eq(accounts.id, params.fxGainLossAccountId), eq(accounts.companyId, params.companyId))
      ),
  ]);
  if (!targetAcc?.isPostable || !gainLossAcc?.isPostable) {
    throw new ValidationError("Target account and FX Gain/Loss account must be postable company accounts.");
  }

  const calc = calculateUnrealizedFxRevaluation({
    foreignBalance: params.foreignBalance,
    carryingFunctionalAmount: params.carryingFunctionalAmount,
    closingRate: params.closingRate,
  });

  const delta = toDecimal(calc.unrealizedGainLoss);
  if (delta.isZero()) {
    throw new ValidationError("Revaluation difference is zero; no journal entry required.");
  }

  const absDelta = toFixedMoney4(delta.abs());
  const isGain = delta.gt(0);

  const posted = await AccountingPostingService.postJournal({
    organizationId: params.organizationId,
    companyId: params.companyId,
    idempotencyKey: `fx-reval-${revKey}`,
    directInput: {
      transactionDate: params.periodEndDate,
      referenceNumber: `FX-${params.periodEndDate}`,
      description: `Period-End FX Revaluation (${from}/${to}) on ${targetAcc.code}`,
      sourceType: "ADJUSTMENT",
      currencyCode: to,
      lines: isGain
        ? [
            {
              accountId: targetAcc.id,
              description: `Unrealized FX gain revaluation (${from})`,
              debitAmount: absDelta,
              creditAmount: "0.0000",
            },
            {
              accountId: gainLossAcc.id,
              description: `Unrealized FX gain (${from}/${to})`,
              debitAmount: "0.0000",
              creditAmount: absDelta,
            },
          ]
        : [
            {
              accountId: gainLossAcc.id,
              description: `Unrealized FX loss (${from}/${to})`,
              debitAmount: absDelta,
              creditAmount: "0.0000",
            },
            {
              accountId: targetAcc.id,
              description: `Unrealized FX loss revaluation (${from})`,
              debitAmount: "0.0000",
              creditAmount: absDelta,
            },
          ],
    },
  });

  const [created] = await db
    .insert(fxRevaluations)
    .values({
      companyId: params.companyId,
      revaluationKey: revKey,
      periodEndDate: params.periodEndDate,
      accountId: targetAcc.id,
      foreignCurrency: from,
      functionalCurrency: to,
      foreignBalance: calc.foreignBalance,
      carryingFunctionalAmount: calc.carryingFunctionalAmount,
      closingRate: toDecimal(params.closingRate).toFixed(8),
      revaluedFunctionalAmount: calc.revaluedFunctionalAmount,
      unrealizedGainLoss: calc.unrealizedGainLoss,
      journalEntryId: posted.id,
      status: "POSTED",
      createdByUserId: params.actorUserId,
    })
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "currency.fx_revaluation_posted",
    targetType: "fx_revaluation",
    targetId: created.id,
    metadata: { revKey, unrealizedGainLoss: created.unrealizedGainLoss },
  });

  return created;
}
