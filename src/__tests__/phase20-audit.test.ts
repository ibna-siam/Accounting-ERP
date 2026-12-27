import { describe, expect, it } from "vitest";
import { buildTrustedOrigins } from "@/lib/auth";
import {
  generateWebhookSecret,
  signWebhookPayload,
  verifyWebhookSignature,
} from "@/lib/integrations/webhooks";
import {
  formatRegionalDate,
  formatRegionalMoney,
  REGIONAL_PRESETS,
} from "@/lib/localization";
import { SYSTEM_ROLE_TEMPLATES } from "@/server/rbac/permissions";

describe("Consolidated Phase 20: Auth Origins, Webhook HMAC Security & Localization", () => {
  it("builds trusted origins covering both localhost and 127.0.0.1 plus configured deployment URLs", () => {
    const origins = buildTrustedOrigins({
      appUrl: "http://127.0.0.1:3000/",
      betterAuthUrl: "https://erp.example.com/",
      extraOrigins: "https://staging.example.com, https://preview.example.com/",
    });
    expect(origins).toContain("http://localhost:3000");
    expect(origins).toContain("http://127.0.0.1:3000");
    expect(origins).toContain("https://erp.example.com");
    expect(origins).toContain("https://staging.example.com");
    expect(origins).toContain("https://preview.example.com");
  });

  it("signs, verifies, and rejects tampered or expired HMAC webhook payloads", () => {
    const secret = generateWebhookSecret();
    expect(secret.startsWith("whsec_")).toBe(true);

    const payload = JSON.stringify({ event: "invoice.issued", amount: "100.0000" });
    const nowTs = String(Math.floor(Date.now() / 1000));
    const sig = signWebhookPayload({ payload, secret, timestamp: nowTs });

    expect(verifyWebhookSignature({ payload, secret, signatureHeader: sig })).toBe(true);
    expect(
      verifyWebhookSignature({
        payload: JSON.stringify({ event: "invoice.issued", amount: "999.0000" }),
        secret,
        signatureHeader: sig,
      })
    ).toBe(false);

    const oldTs = String(Math.floor(Date.now() / 1000) - 900);
    const oldSig = signWebhookPayload({ payload, secret, timestamp: oldTs });
    expect(
      verifyWebhookSignature({ payload, secret, signatureHeader: oldSig, toleranceSeconds: 300 })
    ).toBe(false);
  });

  it("supports configurable regional formatting including Bangladesh BDT & DD/MM/YYYY", () => {
    expect(REGIONAL_PRESETS["bn-BD"].currencyCode).toBe("BDT");
    expect(REGIONAL_PRESETS["bn-BD"].timezone).toBe("Asia/Dhaka");
    expect(REGIONAL_PRESETS["bn-BD"].dateFormat).toBe("DD/MM/YYYY");

    expect(formatRegionalDate("2026-12-27", "DD/MM/YYYY")).toBe("27/12/2026");
    expect(formatRegionalDate("2026-12-27", "MM/DD/YYYY")).toBe("12/27/2026");
    expect(formatRegionalDate("2026-12-27", "YYYY-MM-DD")).toBe("2026-12-27");

    expect(formatRegionalMoney("1234.5", { locale: "en-US", currencyCode: "USD" })).toBe("$1,234.50");
    expect(formatRegionalMoney("1234.5", { locale: "en-BD", currencyCode: "BDT" })).toContain("1,234.50");
  });

  it("enforces strictly read-only permissions with no duplicates on auditor and viewer roles", () => {
    const forbidden = /\.(create|update|delete|post|approve|manage|override|publish|archive|reverse|void|submit|reject|capitalize|transfer)$/;
    for (const slug of ["auditor", "viewer"]) {
      const tpl = SYSTEM_ROLE_TEMPLATES.find((r) => r.slug === slug);
      expect(tpl).toBeDefined();
      const perms = tpl!.permissions;
      expect(new Set(perms).size).toBe(perms.length);
      const mutating = perms.filter((p) => forbidden.test(p));
      expect(mutating).toEqual([]);
    }
  });
});
