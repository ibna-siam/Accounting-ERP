import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { bankAccounts, bankTransfers } from "@/lib/db/schema";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { AccountingPostingService } from "@/server/accounting/posting-service";
import { recordAuditEvent } from "@/server/audit/service";
import { buildBankTransferJournalLines } from "./matching-engine";

export async function listBankTransfers(companyId: string) {
  return getDb()
    .select()
    .from(bankTransfers)
    .where(eq(bankTransfers.companyId, companyId))
    .orderBy(desc(bankTransfers.transferDate), desc(bankTransfers.createdAt));
}

export async function createBankTransfer(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  sourceBankAccountId: string;
  destinationBankAccountId: string;
  transferDate: string;
  amount: string | number;
  reference?: string | null;
  description: string;
  notes?: string | null;
  idempotencyKey: string;
}) {
  if (params.sourceBankAccountId === params.destinationBankAccountId) {
    throw new ValidationError("Source and destination bank accounts must be different.");
  }
  const amtDec = toDecimal(params.amount);
  if (amtDec.lte(0)) {
    throw new ValidationError("Transfer amount must be greater than zero.");
  }
  const amtFixed = toFixedMoney4(amtDec);

  const db = getDb();
  const [existingIdem] = await db
    .select()
    .from(bankTransfers)
    .where(and(eq(bankTransfers.companyId, params.companyId), eq(bankTransfers.idempotencyKey, params.idempotencyKey)));
  if (existingIdem) return existingIdem;

  const [source] = await db
    .select()
    .from(bankAccounts)
    .where(and(eq(bankAccounts.id, params.sourceBankAccountId), eq(bankAccounts.companyId, params.companyId)));
  const [dest] = await db
    .select()
    .from(bankAccounts)
    .where(and(eq(bankAccounts.id, params.destinationBankAccountId), eq(bankAccounts.companyId, params.companyId)));

  if (!source || !dest) {
    throw new ValidationError("Both source and destination bank accounts must belong to this company.");
  }
  if (source.status !== "ACTIVE" || dest.status !== "ACTIVE") {
    throw new ValidationError("Both source and destination bank accounts must be active.");
  }
  if (source.currencyCode !== dest.currencyCode) {
    throw new ValidationError(
      `Cross-currency bank transfers (${source.currencyCode} -> ${dest.currencyCode}) are not supported in Phase 9.`
    );
  }

  const ref = params.reference?.trim() || `TRF-${Date.now().toString().slice(-6)}`;
  const lines = buildBankTransferJournalLines({
    sourceLedgerAccountId: source.linkedAccountId,
    destinationLedgerAccountId: dest.linkedAccountId,
    amount: amtFixed,
    reference: ref,
    description: params.description.trim(),
  });

  const postedJournal = await AccountingPostingService.postJournal({
    organizationId: params.organizationId,
    companyId: params.companyId,
    idempotencyKey: `gl-${params.idempotencyKey}`,
    directInput: {
      transactionDate: params.transferDate,
      referenceNumber: ref,
      description: `Bank Transfer: ${source.accountName} -> ${dest.accountName} (${params.description.trim()})`,
      sourceType: "SYSTEM",
      currencyCode: source.currencyCode,
      lines,
    },
  });

  const [created] = await db
    .insert(bankTransfers)
    .values({
      companyId: params.companyId,
      sourceBankAccountId: source.id,
      destinationBankAccountId: dest.id,
      transferDate: params.transferDate,
      amount: amtFixed,
      currencyCode: source.currencyCode,
      reference: ref,
      description: params.description.trim(),
      notes: params.notes ?? null,
      status: "POSTED",
      journalEntryId: postedJournal.id,
      idempotencyKey: params.idempotencyKey,
      createdByUserId: params.actorUserId,
    })
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "bank_transfer.posted",
    targetType: "bank_transfer",
    targetId: created.id,
    metadata: {
      sourceBankAccountId: source.id,
      destinationBankAccountId: dest.id,
      amount: amtFixed,
      journalEntryId: postedJournal.id,
    },
  });

  return created;
}

export async function reverseBankTransfer(params: {
  organizationId: string;
  companyId: string;
  transferId: string;
  actorUserId: string;
  reason: string;
  reversalDate: string;
  idempotencyKey: string;
}) {
  const db = getDb();
  const [transfer] = await db
    .select()
    .from(bankTransfers)
    .where(and(eq(bankTransfers.id, params.transferId), eq(bankTransfers.companyId, params.companyId)));

  if (!transfer) throw new NotFoundError("Bank transfer not found.");
  if (transfer.status === "REVERSED") throw new ConflictError("Bank transfer is already reversed.");
  if (!transfer.journalEntryId) throw new ValidationError("Bank transfer has no linked journal entry.");

  const reversal = await AccountingPostingService.reverseJournal({
    organizationId: params.organizationId,
    companyId: params.companyId,
    journalEntryId: transfer.journalEntryId,
    reversalDate: params.reversalDate,
    reversalReason: params.reason,
    idempotencyKey: params.idempotencyKey,
  });

  const [updated] = await db
    .update(bankTransfers)
    .set({
      status: "REVERSED",
      reversalJournalEntryId: reversal.id,
      updatedAt: new Date(),
    })
    .where(eq(bankTransfers.id, transfer.id))
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "bank_transfer.reversed",
    targetType: "bank_transfer",
    targetId: updated.id,
    metadata: { reversalJournalEntryId: reversal.id, reason: params.reason },
  });

  return updated;
}
