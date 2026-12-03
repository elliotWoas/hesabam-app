export type ErrorCode =
  | "VALIDATION_ERROR"
  | "AUTHENTICATION_ERROR"
  | "AUTHORIZATION_ERROR"
  | "NOT_FOUND"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "PAYLOAD_TOO_LARGE"
  | "UNSUPPORTED_MEDIA_TYPE"
  | "AI_TIMEOUT"
  | "AI_RATE_LIMIT"
  | "AI_INSUFFICIENT_CREDIT"
  | "AI_MODEL_UNAVAILABLE"
  | "AI_INVALID_OUTPUT"
  | "AI_EMPTY_TRANSCRIPTION"
  | "EXTERNAL_SERVICE_ERROR"
  | "CONFIGURATION_ERROR"
  | "DATABASE_ERROR"
  | "INTERNAL_ERROR";

export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly statusCode: number;
  public readonly userMessage: string;
  public readonly retryable: boolean;
  public readonly details?: Record<string, unknown>;

  constructor(options: {
    code: ErrorCode;
    message: string;
    userMessage: string;
    statusCode: number;
    retryable?: boolean;
    details?: Record<string, unknown>;
    cause?: unknown;
  }) {
    super(options.message, { cause: options.cause });
    this.name = "AppError";
    this.code = options.code;
    this.statusCode = options.statusCode;
    this.userMessage = options.userMessage;
    this.retryable = options.retryable ?? false;
    this.details = options.details;
  }
}

export class ValidationError extends AppError {
  constructor(
    userMessage: string,
    message = userMessage,
    details?: Record<string, unknown>
  ) {
    super({
      code: "VALIDATION_ERROR",
      message,
      userMessage,
      statusCode: 400,
      retryable: false,
      details,
    });
  }
}

export class AuthenticationError extends AppError {
  constructor(userMessage = "برای ادامه باید وارد حساب کاربری شوید.") {
    super({
      code: "AUTHENTICATION_ERROR",
      message: "Authentication required",
      userMessage,
      statusCode: 401,
      retryable: false,
    });
  }
}

export class AuthorizationError extends AppError {
  constructor(userMessage = "شما اجازه دسترسی به این مورد را ندارید.") {
    super({
      code: "AUTHORIZATION_ERROR",
      message: "Forbidden",
      userMessage,
      statusCode: 403,
      retryable: false,
    });
  }
}

export class NotFoundError extends AppError {
  constructor(userMessage = "مورد درخواستی پیدا نشد.") {
    super({
      code: "NOT_FOUND",
      message: "Resource not found",
      userMessage,
      statusCode: 404,
      retryable: false,
    });
  }
}

export class ConflictError extends AppError {
  constructor(userMessage: string, message = userMessage) {
    super({
      code: "CONFLICT",
      message,
      userMessage,
      statusCode: 409,
      retryable: false,
    });
  }
}

export class RateLimitError extends AppError {
  constructor(
    userMessage = "تعداد درخواست‌ها زیاد است. لطفاً کمی صبر کنید."
  ) {
    super({
      code: "RATE_LIMITED",
      message: "Rate limit exceeded",
      userMessage,
      statusCode: 429,
      retryable: true,
    });
  }
}

export interface ApiErrorBody {
  ok: false;
  error: {
    code: ErrorCode;
    message: string;
    retryable: boolean;
    details?: Record<string, unknown>;
  };
}

export function toPublicErrorResponse(err: unknown): {
  status: number;
  body: ApiErrorBody;
} {
  if (err instanceof AppError) {
    return {
      status: err.statusCode,
      body: {
        ok: false,
        error: {
          code: err.code,
          message: err.userMessage,
          retryable: err.retryable,
          ...(err.details ? { details: err.details } : {}),
        },
      },
    };
  }

  return {
    status: 500,
    body: {
      ok: false,
      error: {
        code: "INTERNAL_ERROR",
        message: "خطای غیرمنتظره‌ای رخ داد. لطفاً دوباره تلاش کنید.",
        retryable: true,
      },
    },
  };
}
