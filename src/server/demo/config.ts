/**
 * Shared Demo Environment configuration.
 * Credentials are NEVER hardcoded here — always loaded from local environment variables.
 */
export const DEMO_ORG_SLUG = "meridian-demo-group";
export const DEMO_ORG_NAME = "Meridian Demo Group";
export const DEMO_SEED_VERSION = "1.0.0";

export const DEMO_COMPANIES = {
  bengal: {
    legalName: "Bengal Office Supplies Ltd.",
    displayName: "Bengal Office Supplies",
    country: "Bangladesh",
    city: "Dhaka",
    baseCurrency: "BDT",
    timezone: "Asia/Dhaka",
    businessType: "Trading, Wholesale & Distribution",
  },
  meghna: {
    legalName: "Meghna Digital Solutions Ltd.",
    displayName: "Meghna Digital Solutions",
    country: "Bangladesh",
    city: "Dhaka",
    baseCurrency: "BDT",
    timezone: "Asia/Dhaka",
    businessType: "IT Services & Professional Solutions",
  },
} as const;

export const DEMO_USER_ACCOUNTS = [
  { key: "owner", emailEnv: "DEMO_OWNER_EMAIL", passwordEnv: "DEMO_OWNER_PASSWORD", roleSlug: "organization_owner", name: "Tanvir Rahman", scope: "BOTH" },
  { key: "accountant", emailEnv: "DEMO_ACCOUNTANT_EMAIL", passwordEnv: "DEMO_ACCOUNTANT_PASSWORD", roleSlug: "accountant", name: "Farhana Akter", scope: "BOTH" },
  { key: "sales", emailEnv: "DEMO_SALES_EMAIL", passwordEnv: "DEMO_SALES_PASSWORD", roleSlug: "sales_manager", name: "Imran Hossain", scope: "BENGAL" },
  { key: "projects", emailEnv: "DEMO_PROJECTS_EMAIL", passwordEnv: "DEMO_PROJECTS_PASSWORD", roleSlug: "company_admin", name: "Nadia Chowdhury", scope: "MEGHNA" },
  { key: "auditor", emailEnv: "DEMO_AUDITOR_EMAIL", passwordEnv: "DEMO_AUDITOR_PASSWORD", roleSlug: "auditor", name: "Karim Siddiqui", scope: "BOTH" },
] as const;
