export type ApiErrorCode =
  | "VALIDATION_ERROR"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "PERIOD_LOCKED"
  | "UNBALANCED_JOURNAL"
  | "CONFLICT"
  | "INFRASTRUCTURE_ERROR"
  | "INTERNAL_ERROR";

export class AppError extends Error {
  readonly code: ApiErrorCode;
  readonly statusCode: number;
  readonly details?: Record<string, string[]>;

  constructor(
    code: ApiErrorCode,
    message: string,
    statusCode: number,
    details?: Record<string, string[]>
  ) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: Record<string, string[]>) {
    super("VALIDATION_ERROR", message, 400, details);
  }
}

export class AuthenticationError extends AppError {
  constructor(message = "Authentication required.") {
    super("UNAUTHENTICATED", message, 401);
  }
}

export class AuthorizationError extends AppError {
  constructor(message = "Insufficient permissions.") {
    super("FORBIDDEN", message, 403);
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Requested resource was not found.") {
    super("NOT_FOUND", message, 404);
  }
}

export class ConflictError extends AppError {
  constructor(message: string) {
    super("CONFLICT", message, 409);
  }
}

export class PeriodLockedError extends AppError {
  constructor(message = "Accounting period or lock date prevents posting on this date.") {
    super("PERIOD_LOCKED", message, 422);
  }
}

export class UnbalancedJournalError extends AppError {
  constructor(message = "Journal entry debits and credits must balance exactly.") {
    super("UNBALANCED_JOURNAL", message, 422);
  }
}

export class InfrastructureError extends AppError {
  constructor(message: string) {
    super("INFRASTRUCTURE_ERROR", message, 503);
  }
}

export function toErrorPayload(err: unknown, correlationId?: string) {
  if (err instanceof AppError) {
    return {
      status: err.statusCode,
      body: {
        error: {
          code: err.code,
          message: err.message,
          ...(err.details ? { details: err.details } : {}),
          ...(correlationId ? { correlationId } : {}),
        },
      },
    };
  }
  return {
    status: 500,
    body: {
      error: {
        code: "INTERNAL_ERROR" as const,
        message: "An unexpected internal error occurred.",
        ...(correlationId ? { correlationId } : {}),
      },
    },
  };
}
