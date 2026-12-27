import "server-only";
import { getServerEnv } from "@/lib/env/server";
import { logger } from "@/lib/logger";

export interface TransactionalEmailPayload {
  to: string;
  subject: string;
  text: string;
  category: "email_verification" | "password_reset" | "invitation";
}

export async function sendTransactionalEmail(payload: TransactionalEmailPayload): Promise<{
  delivered: boolean;
  provider: "resend" | "unconfigured";
}> {
  const env = getServerEnv();

  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) {
    logger.warn("Email provider not configured; transactional email not sent", {
      module: "email",
      category: payload.category,
      recipientDomain: payload.to.split("@")[1] ?? "unknown",
    });
    return { delivered: false, provider: "unconfigured" };
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: env.EMAIL_FROM,
      to: [payload.to],
      subject: payload.subject,
      text: payload.text,
    }),
  });

  if (!res.ok) {
    logger.error("Transactional email delivery failed", {
      module: "email",
      category: payload.category,
      status: res.status,
    });
    throw new Error(`Email delivery failed with status ${res.status}`);
  }

  return { delivered: true, provider: "resend" };
}
