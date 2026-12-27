import "server-only";
import { and, asc, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  accounts,
  auditLogs,
  contactAddresses,
  contactPeople,
  contactRoles,
  contacts,
  contactTagAssignments,
  contactTags,
  type ContactAddressType,
  type ContactRoleType,
  type ContactStatus,
  type ContactType,
} from "@/lib/db/schema";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { recordAuditEvent } from "@/server/audit/service";
import type { DbTransaction } from "@/server/transactions/with-transaction";
import { withTransaction } from "@/server/transactions/with-transaction";
import {
  escapeCsvCell,
  evaluateDuplicateWarnings,
  normalizeEmail,
  normalizePhone,
  normalizeTaxOrRegId,
  slugifyTag,
  type DuplicateWarning,
} from "./normalization";

export interface ListContactsParams {
  companyId: string;
  search?: string;
  role?: "CUSTOMER" | "SUPPLIER" | "BOTH" | "OTHER";
  status?: ContactStatus | "ALL";
  contactType?: ContactType;
  tagId?: string;
  sortBy?: "displayName" | "createdAt";
  sortDir?: "asc" | "desc";
  page?: number;
  pageSize?: number;
}

async function validateCompanyAccountReferences(
  tx: DbTransaction,
  companyId: string,
  accountIds: Array<string | null | undefined>
) {
  const ids = Array.from(new Set(accountIds.filter((x): x is string => Boolean(x))));
  if (ids.length === 0) return;

  const found = await tx
    .select({ id: accounts.id })
    .from(accounts)
    .where(and(eq(accounts.companyId, companyId), inArray(accounts.id, ids)));

  if (found.length !== ids.length) {
    throw new ValidationError("Referenced default account does not belong to this company.");
  }
}

export async function findPotentialDuplicates(params: {
  companyId: string;
  displayName: string;
  legalName?: string | null;
  primaryEmail?: string | null;
  primaryPhone?: string | null;
  taxId?: string | null;
  businessRegNumber?: string | null;
  excludeContactId?: string;
}): Promise<DuplicateWarning[]> {
  const db = getDb();
  const normEmail = normalizeEmail(params.primaryEmail);
  const normPhone = normalizePhone(params.primaryPhone);
  const normTax = normalizeTaxOrRegId(params.taxId);
  const normReg = normalizeTaxOrRegId(params.businessRegNumber);

  const orConds = [ilike(contacts.displayName, params.displayName.trim())];
  if (params.legalName?.trim()) {
    orConds.push(ilike(contacts.legalName, params.legalName.trim()));
  }
  if (normEmail) orConds.push(eq(contacts.normalizedEmail, normEmail));
  if (normPhone) orConds.push(eq(contacts.normalizedPhone, normPhone));
  if (normTax) orConds.push(eq(contacts.normalizedTaxId, normTax));
  if (normReg) orConds.push(eq(contacts.normalizedBusinessRegNumber, normReg));

  const candidates = await db
    .select({
      id: contacts.id,
      displayName: contacts.displayName,
      legalName: contacts.legalName,
      normalizedEmail: contacts.normalizedEmail,
      normalizedPhone: contacts.normalizedPhone,
      normalizedTaxId: contacts.normalizedTaxId,
      normalizedBusinessRegNumber: contacts.normalizedBusinessRegNumber,
    })
    .from(contacts)
    .where(and(eq(contacts.companyId, params.companyId), or(...orConds)))
    .limit(20);

  return evaluateDuplicateWarnings(
    {
      displayName: params.displayName,
      legalName: params.legalName ?? null,
      normalizedEmail: normEmail,
      normalizedPhone: normPhone,
      normalizedTaxId: normTax,
      normalizedBusinessRegNumber: normReg,
    },
    candidates,
    params.excludeContactId
  );
}

export async function listContacts(params: ListContactsParams) {
  const db = getDb();
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 25));

  const conditions = [eq(contacts.companyId, params.companyId)];

  if (params.status && params.status !== "ALL") {
    conditions.push(eq(contacts.status, params.status));
  }
  if (params.contactType) {
    conditions.push(eq(contacts.contactType, params.contactType));
  }
  if (params.search?.trim()) {
    const q = `%${params.search.trim()}%`;
    const normPhone = normalizePhone(params.search);
    const normTax = normalizeTaxOrRegId(params.search);
    const searchOr = [
      ilike(contacts.displayName, q),
      ilike(contacts.legalName, q),
      ilike(contacts.primaryEmail, q),
      ilike(contacts.primaryPhone, q),
      ilike(contacts.taxId, q),
    ];
    if (normPhone) searchOr.push(ilike(contacts.normalizedPhone, `%${normPhone}%`));
    if (normTax) searchOr.push(ilike(contacts.normalizedTaxId, `%${normTax}%`));
    conditions.push(or(...searchOr)!);
  }

  // Filter by role via subquery IDs
  if (params.role) {
    if (params.role === "BOTH") {
      const roleRows = await db
        .select({ contactId: contactRoles.contactId, role: contactRoles.role })
        .from(contactRoles)
        .where(
          and(
            eq(contactRoles.companyId, params.companyId),
            inArray(contactRoles.role, ["CUSTOMER", "SUPPLIER"])
          )
        );
      const roleMap = new Map<string, Set<string>>();
      for (const r of roleRows) {
        const s = roleMap.get(r.contactId) ?? new Set<string>();
        s.add(r.role);
        roleMap.set(r.contactId, s);
      }
      const bothIds = Array.from(roleMap.entries())
        .filter(([, s]) => s.has("CUSTOMER") && s.has("SUPPLIER"))
        .map(([id]) => id);
      if (bothIds.length === 0) {
        return { items: [], totalCount: 0, page, pageSize, hasNextPage: false };
      }
      conditions.push(inArray(contacts.id, bothIds));
    } else {
      const roleRows = await db
        .select({ contactId: contactRoles.contactId })
        .from(contactRoles)
        .where(and(eq(contactRoles.companyId, params.companyId), eq(contactRoles.role, params.role)));
      const ids = roleRows.map((r) => r.contactId);
      if (ids.length === 0) {
        return { items: [], totalCount: 0, page, pageSize, hasNextPage: false };
      }
      conditions.push(inArray(contacts.id, ids));
    }
  }

  // Filter by tag
  if (params.tagId) {
    const tagRows = await db
      .select({ contactId: contactTagAssignments.contactId })
      .from(contactTagAssignments)
      .where(
        and(
          eq(contactTagAssignments.companyId, params.companyId),
          eq(contactTagAssignments.tagId, params.tagId)
        )
      );
    const ids = tagRows.map((r) => r.contactId);
    if (ids.length === 0) {
      return { items: [], totalCount: 0, page, pageSize, hasNextPage: false };
    }
    conditions.push(inArray(contacts.id, ids));
  }

  const whereClause = and(...conditions);
  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(contacts)
    .where(whereClause);

  const orderCol = params.sortBy === "createdAt" ? contacts.createdAt : contacts.displayName;
  const orderExpr = params.sortDir === "desc" ? desc(orderCol) : asc(orderCol);

  const rows = await db
    .select()
    .from(contacts)
    .where(whereClause)
    .orderBy(orderExpr)
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  if (rows.length === 0) {
    return { items: [], totalCount: count, page, pageSize, hasNextPage: false };
  }

  const contactIds = rows.map((r) => r.id);
  const [rolesRows, tagRows] = await Promise.all([
    db
      .select()
      .from(contactRoles)
      .where(and(eq(contactRoles.companyId, params.companyId), inArray(contactRoles.contactId, contactIds))),
    db
      .select({
        contactId: contactTagAssignments.contactId,
        tagId: contactTags.id,
        name: contactTags.name,
        slug: contactTags.slug,
        color: contactTags.color,
      })
      .from(contactTagAssignments)
      .innerJoin(contactTags, eq(contactTagAssignments.tagId, contactTags.id))
      .where(
        and(
          eq(contactTagAssignments.companyId, params.companyId),
          inArray(contactTagAssignments.contactId, contactIds)
        )
      ),
  ]);

  const rolesByContact = new Map<string, ContactRoleType[]>();
  for (const r of rolesRows) {
    const arr = rolesByContact.get(r.contactId) ?? [];
    arr.push(r.role as ContactRoleType);
    rolesByContact.set(r.contactId, arr);
  }

  const tagsByContact = new Map<string, Array<{ id: string; name: string; slug: string; color: string | null }>>();
  for (const t of tagRows) {
    const arr = tagsByContact.get(t.contactId) ?? [];
    arr.push({ id: t.tagId, name: t.name, slug: t.slug, color: t.color });
    tagsByContact.set(t.contactId, arr);
  }

  const items = rows.map((r) => ({
    ...r,
    roles: rolesByContact.get(r.id) ?? [],
    tags: tagsByContact.get(r.id) ?? [],
  }));

  return {
    items,
    totalCount: count,
    page,
    pageSize,
    hasNextPage: page * pageSize < count,
  };
}

export async function getContactDetail(params: { companyId: string; contactId: string }) {
  const db = getDb();
  const [contact] = await db
    .select()
    .from(contacts)
    .where(and(eq(contacts.id, params.contactId), eq(contacts.companyId, params.companyId)));

  if (!contact) throw new NotFoundError("Contact not found in this company.");

  const [rolesRows, addresses, people, tags, activity] = await Promise.all([
    db
      .select()
      .from(contactRoles)
      .where(and(eq(contactRoles.companyId, params.companyId), eq(contactRoles.contactId, contact.id))),
    db
      .select()
      .from(contactAddresses)
      .where(and(eq(contactAddresses.companyId, params.companyId), eq(contactAddresses.contactId, contact.id)))
      .orderBy(desc(contactAddresses.isDefaultBilling), asc(contactAddresses.createdAt)),
    db
      .select()
      .from(contactPeople)
      .where(and(eq(contactPeople.companyId, params.companyId), eq(contactPeople.contactId, contact.id)))
      .orderBy(desc(contactPeople.isPrimary), asc(contactPeople.name)),
    db
      .select({
        id: contactTags.id,
        name: contactTags.name,
        slug: contactTags.slug,
        color: contactTags.color,
      })
      .from(contactTagAssignments)
      .innerJoin(contactTags, eq(contactTagAssignments.tagId, contactTags.id))
      .where(
        and(
          eq(contactTagAssignments.companyId, params.companyId),
          eq(contactTagAssignments.contactId, contact.id)
        )
      ),
    db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.companyId, params.companyId), eq(auditLogs.targetId, contact.id)))
      .orderBy(desc(auditLogs.createdAt))
      .limit(25),
  ]);

  return {
    ...contact,
    roles: rolesRows.map((r) => r.role as ContactRoleType),
    addresses,
    people,
    tags,
    activity,
  };
}

export async function createContact(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  contactType: ContactType;
  displayName: string;
  legalName?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  primaryEmail?: string | null;
  secondaryEmail?: string | null;
  primaryPhone?: string | null;
  secondaryPhone?: string | null;
  website?: string | null;
  taxId?: string | null;
  businessRegNumber?: string | null;
  defaultCurrency?: string;
  paymentTermsDays?: number | null;
  creditLimit?: string | null;
  defaultSalesAccountId?: string | null;
  defaultExpenseAccountId?: string | null;
  taxTreatment?: string | null;
  notes?: string | null;
  customFields?: Record<string, string | number | boolean | null>;
  roles: ContactRoleType[];
}) {
  const uniqueRoles = Array.from(new Set(params.roles));
  if (uniqueRoles.length === 0) {
    throw new ValidationError("At least one contact role (CUSTOMER, SUPPLIER, or OTHER) is required.");
  }

  const duplicateWarnings = await findPotentialDuplicates({
    companyId: params.companyId,
    displayName: params.displayName,
    legalName: params.legalName,
    primaryEmail: params.primaryEmail,
    primaryPhone: params.primaryPhone,
    taxId: params.taxId,
    businessRegNumber: params.businessRegNumber,
  });

  const created = await withTransaction(async (tx) => {
    await validateCompanyAccountReferences(tx, params.companyId, [
      params.defaultSalesAccountId,
      params.defaultExpenseAccountId,
    ]);

    const [contact] = await tx
      .insert(contacts)
      .values({
        companyId: params.companyId,
        contactType: params.contactType,
        displayName: params.displayName.trim(),
        legalName: params.legalName?.trim() || null,
        firstName: params.firstName?.trim() || null,
        lastName: params.lastName?.trim() || null,
        primaryEmail: params.primaryEmail?.trim() || null,
        normalizedEmail: normalizeEmail(params.primaryEmail),
        secondaryEmail: params.secondaryEmail?.trim() || null,
        primaryPhone: params.primaryPhone?.trim() || null,
        normalizedPhone: normalizePhone(params.primaryPhone),
        secondaryPhone: params.secondaryPhone?.trim() || null,
        website: params.website?.trim() || null,
        taxId: params.taxId?.trim() || null,
        normalizedTaxId: normalizeTaxOrRegId(params.taxId),
        businessRegNumber: params.businessRegNumber?.trim() || null,
        normalizedBusinessRegNumber: normalizeTaxOrRegId(params.businessRegNumber),
        defaultCurrency: (params.defaultCurrency ?? "USD").toUpperCase(),
        paymentTermsDays: params.paymentTermsDays ?? null,
        creditLimit: params.creditLimit ?? null,
        defaultSalesAccountId: params.defaultSalesAccountId ?? null,
        defaultExpenseAccountId: params.defaultExpenseAccountId ?? null,
        taxTreatment: params.taxTreatment ?? null,
        notes: params.notes ?? null,
        customFields: params.customFields ?? {},
        status: "ACTIVE",
        createdByUserId: params.actorUserId,
        updatedByUserId: params.actorUserId,
      })
      .returning();

    await tx.insert(contactRoles).values(
      uniqueRoles.map((role) => ({
        companyId: params.companyId,
        contactId: contact.id,
        role,
      }))
    );

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "contact.created",
        targetType: "contact",
        targetId: contact.id,
        metadata: {
          displayName: contact.displayName,
          contactType: contact.contactType,
          roles: uniqueRoles,
        },
      },
      tx
    );

    return { ...contact, roles: uniqueRoles };
  });

  return { contact: created, duplicateWarnings };
}

export async function updateContact(params: {
  organizationId: string;
  companyId: string;
  contactId: string;
  actorUserId: string;
  contactType?: ContactType;
  displayName?: string;
  legalName?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  primaryEmail?: string | null;
  secondaryEmail?: string | null;
  primaryPhone?: string | null;
  secondaryPhone?: string | null;
  website?: string | null;
  taxId?: string | null;
  businessRegNumber?: string | null;
  defaultCurrency?: string;
  paymentTermsDays?: number | null;
  creditLimit?: string | null;
  defaultSalesAccountId?: string | null;
  defaultExpenseAccountId?: string | null;
  taxTreatment?: string | null;
  notes?: string | null;
  customFields?: Record<string, string | number | boolean | null>;
}) {
  return withTransaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(contacts)
      .where(and(eq(contacts.id, params.contactId), eq(contacts.companyId, params.companyId)));

    if (!existing) throw new NotFoundError("Contact not found in this company.");

    await validateCompanyAccountReferences(tx, params.companyId, [
      params.defaultSalesAccountId,
      params.defaultExpenseAccountId,
    ]);

    const [updated] = await tx
      .update(contacts)
      .set({
        ...(params.contactType ? { contactType: params.contactType } : {}),
        ...(params.displayName ? { displayName: params.displayName.trim() } : {}),
        ...(params.legalName !== undefined ? { legalName: params.legalName?.trim() || null } : {}),
        ...(params.firstName !== undefined ? { firstName: params.firstName?.trim() || null } : {}),
        ...(params.lastName !== undefined ? { lastName: params.lastName?.trim() || null } : {}),
        ...(params.primaryEmail !== undefined
          ? {
              primaryEmail: params.primaryEmail?.trim() || null,
              normalizedEmail: normalizeEmail(params.primaryEmail),
            }
          : {}),
        ...(params.secondaryEmail !== undefined ? { secondaryEmail: params.secondaryEmail?.trim() || null } : {}),
        ...(params.primaryPhone !== undefined
          ? {
              primaryPhone: params.primaryPhone?.trim() || null,
              normalizedPhone: normalizePhone(params.primaryPhone),
            }
          : {}),
        ...(params.secondaryPhone !== undefined ? { secondaryPhone: params.secondaryPhone?.trim() || null } : {}),
        ...(params.website !== undefined ? { website: params.website?.trim() || null } : {}),
        ...(params.taxId !== undefined
          ? {
              taxId: params.taxId?.trim() || null,
              normalizedTaxId: normalizeTaxOrRegId(params.taxId),
            }
          : {}),
        ...(params.businessRegNumber !== undefined
          ? {
              businessRegNumber: params.businessRegNumber?.trim() || null,
              normalizedBusinessRegNumber: normalizeTaxOrRegId(params.businessRegNumber),
            }
          : {}),
        ...(params.defaultCurrency ? { defaultCurrency: params.defaultCurrency.toUpperCase() } : {}),
        ...(params.paymentTermsDays !== undefined ? { paymentTermsDays: params.paymentTermsDays } : {}),
        ...(params.creditLimit !== undefined ? { creditLimit: params.creditLimit } : {}),
        ...(params.defaultSalesAccountId !== undefined
          ? { defaultSalesAccountId: params.defaultSalesAccountId }
          : {}),
        ...(params.defaultExpenseAccountId !== undefined
          ? { defaultExpenseAccountId: params.defaultExpenseAccountId }
          : {}),
        ...(params.taxTreatment !== undefined ? { taxTreatment: params.taxTreatment } : {}),
        ...(params.notes !== undefined ? { notes: params.notes } : {}),
        ...(params.customFields !== undefined ? { customFields: params.customFields } : {}),
        updatedByUserId: params.actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(contacts.id, existing.id))
      .returning();

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "contact.updated",
        targetType: "contact",
        targetId: updated.id,
        metadata: { displayName: updated.displayName },
      },
      tx
    );

    return updated;
  });
}

export async function setContactStatus(params: {
  organizationId: string;
  companyId: string;
  contactId: string;
  actorUserId: string;
  status: ContactStatus;
}) {
  return withTransaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(contacts)
      .where(and(eq(contacts.id, params.contactId), eq(contacts.companyId, params.companyId)));

    if (!existing) throw new NotFoundError("Contact not found in this company.");

    const [updated] = await tx
      .update(contacts)
      .set({ status: params.status, updatedByUserId: params.actorUserId, updatedAt: new Date() })
      .where(eq(contacts.id, existing.id))
      .returning();

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: params.status === "ARCHIVED" ? "contact.archived" : "contact.reactivated",
        targetType: "contact",
        targetId: updated.id,
        metadata: { displayName: updated.displayName },
      },
      tx
    );

    return updated;
  });
}

export async function setContactRoles(params: {
  organizationId: string;
  companyId: string;
  contactId: string;
  actorUserId: string;
  roles: ContactRoleType[];
}) {
  const uniqueRoles = Array.from(new Set(params.roles));
  if (uniqueRoles.length === 0) {
    throw new ValidationError("Contact must retain at least one role.");
  }

  return withTransaction(async (tx) => {
    const [existing] = await tx
      .select({ id: contacts.id })
      .from(contacts)
      .where(and(eq(contacts.id, params.contactId), eq(contacts.companyId, params.companyId)));
    if (!existing) throw new NotFoundError("Contact not found in this company.");

    await tx
      .delete(contactRoles)
      .where(and(eq(contactRoles.companyId, params.companyId), eq(contactRoles.contactId, existing.id)));

    await tx.insert(contactRoles).values(
      uniqueRoles.map((role) => ({
        companyId: params.companyId,
        contactId: existing.id,
        role,
      }))
    );

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "contact.roles_updated",
        targetType: "contact",
        targetId: existing.id,
        metadata: { roles: uniqueRoles },
      },
      tx
    );

    return uniqueRoles;
  });
}

export async function createContactAddress(params: {
  organizationId: string;
  companyId: string;
  contactId: string;
  actorUserId: string;
  addressType: ContactAddressType;
  label?: string | null;
  addressLine1: string;
  addressLine2?: string | null;
  city?: string | null;
  stateProvince?: string | null;
  postalCode?: string | null;
  country?: string | null;
  isDefaultBilling?: boolean;
  isDefaultShipping?: boolean;
}) {
  return withTransaction(async (tx) => {
    const [existing] = await tx
      .select({ id: contacts.id })
      .from(contacts)
      .where(and(eq(contacts.id, params.contactId), eq(contacts.companyId, params.companyId)));
    if (!existing) throw new NotFoundError("Contact not found in this company.");

    if (params.isDefaultBilling) {
      await tx
        .update(contactAddresses)
        .set({ isDefaultBilling: false, updatedAt: new Date() })
        .where(and(eq(contactAddresses.companyId, params.companyId), eq(contactAddresses.contactId, existing.id)));
    }
    if (params.isDefaultShipping) {
      await tx
        .update(contactAddresses)
        .set({ isDefaultShipping: false, updatedAt: new Date() })
        .where(and(eq(contactAddresses.companyId, params.companyId), eq(contactAddresses.contactId, existing.id)));
    }

    const [created] = await tx
      .insert(contactAddresses)
      .values({
        companyId: params.companyId,
        contactId: existing.id,
        addressType: params.addressType,
        label: params.label?.trim() || null,
        addressLine1: params.addressLine1.trim(),
        addressLine2: params.addressLine2?.trim() || null,
        city: params.city?.trim() || null,
        stateProvince: params.stateProvince?.trim() || null,
        postalCode: params.postalCode?.trim() || null,
        country: params.country?.trim() || null,
        isDefaultBilling: Boolean(params.isDefaultBilling),
        isDefaultShipping: Boolean(params.isDefaultShipping),
      })
      .returning();

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "contact.address_added",
        targetType: "contact",
        targetId: existing.id,
        metadata: { addressId: created.id, addressType: created.addressType },
      },
      tx
    );

    return created;
  });
}

export async function deleteContactAddress(params: {
  organizationId: string;
  companyId: string;
  contactId: string;
  addressId: string;
  actorUserId: string;
}) {
  return withTransaction(async (tx) => {
    const [deleted] = await tx
      .delete(contactAddresses)
      .where(
        and(
          eq(contactAddresses.id, params.addressId),
          eq(contactAddresses.contactId, params.contactId),
          eq(contactAddresses.companyId, params.companyId)
        )
      )
      .returning();

    if (!deleted) throw new NotFoundError("Address not found for this contact.");

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "contact.address_deleted",
        targetType: "contact",
        targetId: params.contactId,
        metadata: { addressId: deleted.id },
      },
      tx
    );

    return deleted;
  });
}

export async function addContactPerson(params: {
  organizationId: string;
  companyId: string;
  contactId: string;
  actorUserId: string;
  name: string;
  jobTitle?: string | null;
  email?: string | null;
  phone?: string | null;
  isPrimary?: boolean;
}) {
  return withTransaction(async (tx) => {
    const [existing] = await tx
      .select({ id: contacts.id })
      .from(contacts)
      .where(and(eq(contacts.id, params.contactId), eq(contacts.companyId, params.companyId)));
    if (!existing) throw new NotFoundError("Contact not found in this company.");

    if (params.isPrimary) {
      await tx
        .update(contactPeople)
        .set({ isPrimary: false, updatedAt: new Date() })
        .where(and(eq(contactPeople.companyId, params.companyId), eq(contactPeople.contactId, existing.id)));
    }

    const [person] = await tx
      .insert(contactPeople)
      .values({
        companyId: params.companyId,
        contactId: existing.id,
        name: params.name.trim(),
        jobTitle: params.jobTitle?.trim() || null,
        email: params.email?.trim() || null,
        phone: params.phone?.trim() || null,
        isPrimary: Boolean(params.isPrimary),
        isActive: true,
      })
      .returning();

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "contact.person_added",
        targetType: "contact",
        targetId: existing.id,
        metadata: { personId: person.id, name: person.name },
      },
      tx
    );

    return person;
  });
}

export async function deactivateContactPerson(params: {
  organizationId: string;
  companyId: string;
  contactId: string;
  personId: string;
  actorUserId: string;
}) {
  return withTransaction(async (tx) => {
    const [updated] = await tx
      .update(contactPeople)
      .set({ isActive: false, isPrimary: false, updatedAt: new Date() })
      .where(
        and(
          eq(contactPeople.id, params.personId),
          eq(contactPeople.contactId, params.contactId),
          eq(contactPeople.companyId, params.companyId)
        )
      )
      .returning();

    if (!updated) throw new NotFoundError("Associated person not found.");

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "contact.person_deactivated",
        targetType: "contact",
        targetId: params.contactId,
        metadata: { personId: updated.id },
      },
      tx
    );

    return updated;
  });
}

export async function listCompanyTags(companyId: string) {
  return getDb()
    .select()
    .from(contactTags)
    .where(eq(contactTags.companyId, companyId))
    .orderBy(asc(contactTags.name));
}

export async function createContactTag(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  name: string;
  color?: string | null;
}) {
  const slug = slugifyTag(params.name);
  if (!slug) throw new ValidationError("Tag name must contain alphanumeric characters.");

  return withTransaction(async (tx) => {
    const existing = await tx
      .select({ id: contactTags.id })
      .from(contactTags)
      .where(and(eq(contactTags.companyId, params.companyId), eq(contactTags.slug, slug)));

    if (existing.length > 0) {
      throw new ConflictError(`Tag '${params.name}' already exists in this company.`);
    }

    const [tag] = await tx
      .insert(contactTags)
      .values({
        companyId: params.companyId,
        name: params.name.trim(),
        slug,
        color: params.color ?? null,
      })
      .returning();

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "contact_tag.created",
        targetType: "contact_tag",
        targetId: tag.id,
        metadata: { name: tag.name, slug: tag.slug },
      },
      tx
    );

    return tag;
  });
}

export async function assignTagToContact(params: {
  organizationId: string;
  companyId: string;
  contactId: string;
  tagId: string;
  actorUserId: string;
}) {
  return withTransaction(async (tx) => {
    const [[contact], [tag]] = await Promise.all([
      tx
        .select({ id: contacts.id })
        .from(contacts)
        .where(and(eq(contacts.id, params.contactId), eq(contacts.companyId, params.companyId))),
      tx
        .select({ id: contactTags.id, name: contactTags.name })
        .from(contactTags)
        .where(and(eq(contactTags.id, params.tagId), eq(contactTags.companyId, params.companyId))),
    ]);

    if (!contact) throw new NotFoundError("Contact not found in this company.");
    if (!tag) throw new NotFoundError("Tag not found in this company.");

    await tx
      .insert(contactTagAssignments)
      .values({ companyId: params.companyId, contactId: contact.id, tagId: tag.id })
      .onConflictDoNothing();

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "contact.tag_assigned",
        targetType: "contact",
        targetId: contact.id,
        metadata: { tagId: tag.id, tagName: tag.name },
      },
      tx
    );
  });
}

export async function removeTagFromContact(params: {
  organizationId: string;
  companyId: string;
  contactId: string;
  tagId: string;
  actorUserId: string;
}) {
  return withTransaction(async (tx) => {
    await tx
      .delete(contactTagAssignments)
      .where(
        and(
          eq(contactTagAssignments.companyId, params.companyId),
          eq(contactTagAssignments.contactId, params.contactId),
          eq(contactTagAssignments.tagId, params.tagId)
        )
      );

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "contact.tag_removed",
        targetType: "contact",
        targetId: params.contactId,
        metadata: { tagId: params.tagId },
      },
      tx
    );
  });
}

export async function exportContactsCsv(params: ListContactsParams): Promise<string> {
  const result = await listContacts({ ...params, page: 1, pageSize: 100 });
  const header = [
    "Display Name",
    "Legal Name",
    "Type",
    "Roles",
    "Email",
    "Phone",
    "Tax ID",
    "Currency",
    "Status",
  ].join(",");

  const lines = result.items.map((c) =>
    [
      escapeCsvCell(c.displayName),
      escapeCsvCell(c.legalName),
      escapeCsvCell(c.contactType),
      escapeCsvCell(c.roles.join("; ")),
      escapeCsvCell(c.primaryEmail),
      escapeCsvCell(c.primaryPhone),
      escapeCsvCell(c.taxId),
      escapeCsvCell(c.defaultCurrency),
      escapeCsvCell(c.status),
    ].join(",")
  );

  return [header, ...lines].join("\r\n");
}
