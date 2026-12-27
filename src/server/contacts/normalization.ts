export function normalizeEmail(email?: string | null): string | null {
  if (!email) return null;
  const trimmed = email.trim().toLowerCase();
  return trimmed.length > 0 ? trimmed : null;
}

export function normalizePhone(phone?: string | null): string | null {
  if (!phone) return null;
  const trimmed = phone.trim();
  if (!trimmed) return null;
  const hasLeadingPlus = trimmed.startsWith("+");
  const digits = trimmed.replace(/\D/g, "");
  if (!digits) return null;
  return hasLeadingPlus ? `+${digits}` : digits;
}

export function normalizeTaxOrRegId(value?: string | null): string | null {
  if (!value) return null;
  const cleaned = value.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  return cleaned.length > 0 ? cleaned : null;
}

export function slugifyTag(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

export interface DuplicateCandidateInput {
  id: string;
  displayName: string;
  legalName: string | null;
  normalizedEmail: string | null;
  normalizedPhone: string | null;
  normalizedTaxId: string | null;
  normalizedBusinessRegNumber: string | null;
}

export interface DuplicateWarning {
  contactId: string;
  displayName: string;
  reasons: string[];
}

export function evaluateDuplicateWarnings(
  incoming: {
    displayName: string;
    legalName?: string | null;
    normalizedEmail: string | null;
    normalizedPhone: string | null;
    normalizedTaxId: string | null;
    normalizedBusinessRegNumber: string | null;
  },
  existing: DuplicateCandidateInput[],
  excludeContactId?: string
): DuplicateWarning[] {
  const warnings: DuplicateWarning[] = [];
  const incomingName = incoming.displayName.trim().toLowerCase();
  const incomingLegal = incoming.legalName?.trim().toLowerCase() ?? null;

  for (const row of existing) {
    if (excludeContactId && row.id === excludeContactId) continue;
    const reasons: string[] = [];

    if (incoming.normalizedEmail && row.normalizedEmail === incoming.normalizedEmail) {
      reasons.push("Matching email address");
    }
    if (incoming.normalizedPhone && row.normalizedPhone === incoming.normalizedPhone) {
      reasons.push("Matching phone number");
    }
    if (incoming.normalizedTaxId && row.normalizedTaxId === incoming.normalizedTaxId) {
      reasons.push("Matching tax identification number");
    }
    if (
      incoming.normalizedBusinessRegNumber &&
      row.normalizedBusinessRegNumber === incoming.normalizedBusinessRegNumber
    ) {
      reasons.push("Matching business registration number");
    }
    const existingName = row.displayName.trim().toLowerCase();
    const existingLegal = row.legalName?.trim().toLowerCase() ?? null;
    if (
      incomingName &&
      (existingName === incomingName || (incomingLegal && existingLegal && existingLegal === incomingLegal))
    ) {
      reasons.push("Matching display or legal name");
    }

    if (reasons.length > 0) {
      warnings.push({
        contactId: row.id,
        displayName: row.displayName,
        reasons,
      });
    }
  }

  return warnings;
}

export function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}
