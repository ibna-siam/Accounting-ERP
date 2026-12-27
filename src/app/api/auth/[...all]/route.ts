import { toNextJsHandler } from "better-auth/next-js";
import { NextResponse } from "next/server";
import { getAuth } from "@/lib/auth";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    return await toNextJsHandler(getAuth()).GET(request);
  } catch (err) {
    logger.error("Auth GET handler failed", {
      module: "auth-route",
      errorMessage: err instanceof Error ? err.message : "unknown",
    });
    return NextResponse.json(
      { error: { code: "AUTH_ERROR", message: "Authentication service error." } },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    return await toNextJsHandler(getAuth()).POST(request);
  } catch (err) {
    logger.error("Auth POST handler failed", {
      module: "auth-route",
      errorMessage: err instanceof Error ? err.message : "unknown",
    });
    return NextResponse.json(
      { error: { code: "AUTH_ERROR", message: "Authentication service error." } },
      { status: 500 }
    );
  }
}
