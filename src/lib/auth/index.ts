import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { getDb } from "@/lib/db";
import { account, session, user, verification } from "@/lib/db/schema/auth";
import { sendTransactionalEmail } from "@/lib/email";
import { getServerEnv } from "@/lib/env/server";
import { logger } from "@/lib/logger";

export function buildTrustedOrigins(params?: {
  appUrl?: string;
  betterAuthUrl?: string;
  extraOrigins?: string;
}): string[] {
  const origins = new Set<string>([
    "http://localhost:3000",
    "http://127.0.0.1:3000",
  ]);
  if (params?.appUrl) origins.add(params.appUrl.replace(/\/$/, ""));
  if (params?.betterAuthUrl) origins.add(params.betterAuthUrl.replace(/\/$/, ""));
  if (params?.extraOrigins) {
    for (const o of params.extraOrigins.split(",")) {
      const clean = o.trim().replace(/\/$/, "");
      if (clean) origins.add(clean);
    }
  }
  return Array.from(origins);
}

function createAuthInstance() {
  const env = getServerEnv();
  const baseURL = env.BETTER_AUTH_URL ?? env.APP_URL;
  const isProd = env.NODE_ENV === "production";

  return betterAuth({
    appName: "Meridian Accounting ERP",
    baseURL,
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: buildTrustedOrigins({
      appUrl: env.APP_URL,
      betterAuthUrl: env.BETTER_AUTH_URL,
      extraOrigins: process.env.BETTER_AUTH_TRUSTED_ORIGINS,
    }),
    database: drizzleAdapter(getDb(), {
      provider: "pg",
      schema: { user, session, account, verification },
    }),
    advanced: {
      useSecureCookies: isProd,
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: "lax",
        secure: isProd,
      },
    },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 10,
      maxPasswordLength: 128,
      requireEmailVerification: false,
      revokeSessionsOnPasswordReset: true,
      async sendResetPassword({ user: targetUser, url }) {
        try {
          await sendTransactionalEmail({
            to: targetUser.email,
            subject: "Reset your Meridian Accounting ERP password",
            text: `Use this link to reset your password (expires soon): ${url}`,
            category: "password_reset",
          });
        } catch (err) {
          logger.error("Password reset email dispatch failed", {
            module: "auth",
            errorMessage: err instanceof Error ? err.message : "unknown",
          });
        }
      },
    },
    emailVerification: {
      sendOnSignUp: Boolean(env.RESEND_API_KEY && env.EMAIL_FROM),
      autoSignInAfterVerification: true,
      async sendVerificationEmail({ user: targetUser, url }) {
        try {
          await sendTransactionalEmail({
            to: targetUser.email,
            subject: "Verify your email for Meridian Accounting ERP",
            text: `Verify your email address by visiting: ${url}`,
            category: "email_verification",
          });
        } catch (err) {
          logger.error("Verification email dispatch failed", {
            module: "auth",
            errorMessage: err instanceof Error ? err.message : "unknown",
          });
        }
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7, // 7 days
      updateAge: 60 * 60 * 24, // 1 day
      cookieCache: {
        enabled: true,
        maxAge: 60 * 5,
      },
    },
    rateLimit: {
      enabled: true,
      window: 60,
      max: 20,
    },
    user: {
      changeEmail: {
        enabled: true,
      },
    },
    plugins: [nextCookies()],
  });
}

type AuthInstance = ReturnType<typeof createAuthInstance>;

const globalForAuth = globalThis as unknown as {
  betterAuth?: AuthInstance;
};

export function getAuth(): AuthInstance {
  if (globalForAuth.betterAuth) return globalForAuth.betterAuth;
  const instance = createAuthInstance();
  if (process.env.NODE_ENV !== "production") {
    globalForAuth.betterAuth = instance;
  }
  return instance;
}
