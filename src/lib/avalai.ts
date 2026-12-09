import OpenAI, { APIError } from "openai";
import { requireAvalAIConfig } from "@/lib/env";
import { AppError } from "@/lib/errors";

export type AvalAIClient = OpenAI;

let cachedClient: { key: string; baseURL: string; timeoutMs: number; client: OpenAI } | null = null;

export function getAvalAIClient(): OpenAI {
  const cfg = requireAvalAIConfig();
  if (
    cachedClient &&
    cachedClient.key === cfg.apiKey &&
    cachedClient.baseURL === cfg.baseURL &&
    cachedClient.timeoutMs === cfg.timeoutMs
  ) {
    return cachedClient.client;
  }

  const client = new OpenAI({
    apiKey: cfg.apiKey,
    baseURL: cfg.baseURL,
    timeout: cfg.timeoutMs,
    maxRetries: 0,
  });

  cachedClient = {
    key: cfg.apiKey,
    baseURL: cfg.baseURL,
    timeoutMs: cfg.timeoutMs,
    client,
  };
  return client;
}

export function mapAvalAIError(err: unknown, stage: "stt" | "extraction"): AppError {
  if (err instanceof AppError) {
    return err;
  }

  const stageLabel = stage === "stt" ? "تبدیل صدا به متن" : "تحلیل مالی متن";

  if (err instanceof Error && (err.name === "APIConnectionTimeoutError" || /timeout|timed out|abort/i.test(err.message))) {
    return new AppError({
      code: "AI_TIMEOUT",
      message: `AvalAI timeout during ${stage}`,
      userMessage: `زمان ${stageLabel} به پایان رسید. لطفاً دوباره تلاش کنید.`,
      statusCode: 504,
      retryable: true,
      cause: err,
    });
  }

  if (err instanceof APIError) {
    const status = err.status ?? 502;
    if (status === 401 || status === 403) {
      return new AppError({
        code: "CONFIGURATION_ERROR",
        message: `AvalAI authentication error (${status})`,
        userMessage: "پیکربندی سرویس هوش مصنوعی معتبر نیست. با پشتیبانی تماس بگیرید.",
        statusCode: 503,
        retryable: false,
        cause: err,
      });
    }
    if (status === 402) {
      return new AppError({
        code: "AI_INSUFFICIENT_CREDIT",
        message: "AvalAI insufficient credit",
        userMessage: "اعتبار سرویس هوش مصنوعی کافی نیست.",
        statusCode: 503,
        retryable: false,
        cause: err,
      });
    }
    if (
      status === 404 ||
      (stage === "stt" &&
        status === 400 &&
        /requested model .*not supported by .*audio\/transcriptions/i.test(err.message))
    ) {
      return new AppError({
        code: "AI_MODEL_UNAVAILABLE",
        message: `AvalAI model unavailable (${status})`,
        userMessage: `مدل انتخاب‌شده برای ${stageLabel} در دسترس نیست.`,
        statusCode: 503,
        retryable: false,
        cause: err,
      });
    }
    if (status === 429) {
      return new AppError({
        code: "AI_RATE_LIMIT",
        message: "AvalAI rate limit exceeded",
        userMessage: "سرویس هوش مصنوعی موقتاً شلوغ است. چند لحظه دیگر دوباره تلاش کنید.",
        statusCode: 429,
        retryable: true,
        cause: err,
      });
    }
    if (status >= 500) {
      return new AppError({
        code: "EXTERNAL_SERVICE_ERROR",
        message: `AvalAI upstream server error (${status})`,
        userMessage: `سرویس ${stageLabel} موقتاً پاسخگو نیست. لطفاً کمی بعد دوباره تلاش کنید.`,
        statusCode: 502,
        retryable: true,
        cause: err,
      });
    }
  }

  return new AppError({
    code: "EXTERNAL_SERVICE_ERROR",
    message: `Unexpected error during AvalAI ${stage}`,
    userMessage: `در مرحله ${stageLabel} خطایی رخ داد. می‌توانید دوباره تلاش کنید.`,
    statusCode: 502,
    retryable: true,
    cause: err,
  });
}
