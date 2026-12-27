import {
  boolean,
  char,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { accounts } from "./accounting";
import { user } from "./auth";
import { companies } from "./tenancy";

export const CONTACT_TYPES = ["INDIVIDUAL", "BUSINESS"] as const;
export type ContactType = (typeof CONTACT_TYPES)[number];

export const CONTACT_ROLES = ["CUSTOMER", "SUPPLIER", "OTHER"] as const;
export type ContactRoleType = (typeof CONTACT_ROLES)[number];

export const CONTACT_ADDRESS_TYPES = [
  "BILLING",
  "SHIPPING",
  "BUSINESS",
  "REGISTERED",
  "RESIDENTIAL",
  "OTHER",
] as const;
export type ContactAddressType = (typeof CONTACT_ADDRESS_TYPES)[number];

export const CONTACT_STATUSES = ["ACTIVE", "ARCHIVED"] as const;
export type ContactStatus = (typeof CONTACT_STATUSES)[number];

export const contacts = pgTable(
  "contacts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    contactType: text("contact_type").notNull(), // INDIVIDUAL | BUSINESS
    displayName: text("display_name").notNull(),
    legalName: text("legal_name"),
    firstName: text("first_name"),
    lastName: text("last_name"),
    primaryEmail: text("primary_email"),
    normalizedEmail: text("normalized_email"),
    secondaryEmail: text("secondary_email"),
    primaryPhone: text("primary_phone"),
    normalizedPhone: text("normalized_phone"),
    secondaryPhone: text("secondary_phone"),
    website: text("website"),
    taxId: text("tax_id"),
    normalizedTaxId: text("normalized_tax_id"),
    businessRegNumber: text("business_reg_number"),
    normalizedBusinessRegNumber: text("normalized_business_reg_number"),
    defaultCurrency: char("default_currency", { length: 3 }).notNull().default("USD"),
    paymentTermsDays: integer("payment_terms_days"),
    creditLimit: numeric("credit_limit", { precision: 19, scale: 4 }),
    defaultSalesAccountId: uuid("default_sales_account_id").references(() => accounts.id, {
      onDelete: "set null",
    }),
    defaultExpenseAccountId: uuid("default_expense_account_id").references(() => accounts.id, {
      onDelete: "set null",
    }),
    taxTreatment: text("tax_treatment"),
    notes: text("notes"),
    customFields: jsonb("custom_fields").$type<Record<string, string | number | boolean | null>>().notNull().default({}),
    status: text("status").notNull().default("ACTIVE"), // ACTIVE | ARCHIVED
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    updatedByUserId: text("updated_by_user_id").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("contacts_company_status_idx").on(table.companyId, table.status),
    index("contacts_company_display_name_idx").on(table.companyId, table.displayName),
    index("contacts_company_email_idx").on(table.companyId, table.normalizedEmail),
    index("contacts_company_phone_idx").on(table.companyId, table.normalizedPhone),
    index("contacts_company_tax_id_idx").on(table.companyId, table.normalizedTaxId),
    index("contacts_company_reg_num_idx").on(table.companyId, table.normalizedBusinessRegNumber),
  ]
);

export const contactRoles = pgTable(
  "contact_roles",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "cascade" }),
    role: text("role").notNull(), // CUSTOMER | SUPPLIER | OTHER
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("contact_roles_contact_role_uidx").on(table.contactId, table.role),
    index("contact_roles_company_role_idx").on(table.companyId, table.role),
  ]
);

export const contactAddresses = pgTable(
  "contact_addresses",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "cascade" }),
    addressType: text("address_type").notNull(), // BILLING | SHIPPING | BUSINESS | REGISTERED | RESIDENTIAL | OTHER
    label: text("label"),
    addressLine1: text("address_line1").notNull(),
    addressLine2: text("address_line2"),
    city: text("city"),
    stateProvince: text("state_province"),
    postalCode: text("postal_code"),
    country: text("country"),
    isDefaultBilling: boolean("is_default_billing").notNull().default(false),
    isDefaultShipping: boolean("is_default_shipping").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("contact_addresses_company_contact_idx").on(table.companyId, table.contactId)]
);

export const contactPeople = pgTable(
  "contact_people",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    jobTitle: text("job_title"),
    email: text("email"),
    phone: text("phone"),
    isPrimary: boolean("is_primary").notNull().default(false),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("contact_people_company_contact_idx").on(table.companyId, table.contactId)]
);

export const contactTags = pgTable(
  "contact_tags",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    color: text("color"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("contact_tags_company_slug_uidx").on(table.companyId, table.slug)]
);

export const contactTagAssignments = pgTable(
  "contact_tag_assignments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "cascade" }),
    tagId: uuid("tag_id")
      .notNull()
      .references(() => contactTags.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("contact_tag_assignments_uidx").on(table.contactId, table.tagId),
    index("contact_tag_assignments_company_tag_idx").on(table.companyId, table.tagId),
  ]
);
