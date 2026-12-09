import { z } from "zod";
import { DEFAULT_STT_MODEL } from "@/modules/ai/speech/stt-models";

const ExtractionEndpointSchema = z.enum(["responses", "chat_completions"]);

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  MONGODB_URI: z.string().trim().optional().default(""),
  AUTH_SECRET: z.string().trim().optional().default(""),
  AUTH_URL: z.string().trim().optional().default("http://localhost:3000"),
  AVALAI_API_KEY: z.string().trim().optional().default(""),
  AVALAI_BASE_URL: z
    .string()
    .trim()
    .url()
    .default("https://api.avalai.ir/v1"),
  AVALAI_STT_MODEL: z
    .string()
    .trim()
    .min(1)
    .default(DEFAULT_STT_MODEL),
  AVALAI_EXTRACTION_MODEL: z.string().trim().min(1).default("gpt-5-nano"),
  AVALAI_EXTRACTION_ENDPOINT: ExtractionEndpointSchema.default("responses"),
  AVALAI_REQUEST_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(1000)
    .max(120000)
    .default(30000),
  MAX_AUDIO_DURATION_SECONDS: z.coerce
    .number()
    .int()
    .min(5)
    .max(600)
    .default(120),
  APP_TIMEZONE: z.string().trim().min(1).default("Asia/Tehran"),
  CRON_SECRET: z.string().trim().optional().default(""),
  WEEKLY_REPORT_DAY: z.string().trim().default("WEDNESDAY"),
  WEEKLY_REPORT_TIME: z
    .string()
    .trim()
    .regex(/^\d{2}:\d{2}$/, "WEEKLY_REPORT_TIME must be HH:MM")
    .default("09:00"),
  SMS_PROVIDER: z.enum(["test", "webhook", "disabled"]).default("test"),
  SMS_API_KEY: z.string().trim().optional().default(""),
  SMS_SENDER: z.string().trim().default("Hesabam"),
  SMS_WEBHOOK_URL: z.string().trim().optional().default(""),
});

export type AppEnv = z.infer<typeof EnvSchema>;

let cachedEnv: AppEnv | null = null;

export function getEnv(forceReload = false): AppEnv {
  if (cachedEnv && !forceReload) {
    return cachedEnv;
  }

  const parsed = EnvSchema.safeParse({
    NODE_ENV: process.env.NODE_ENV || undefined,
    MONGODB_URI: process.env.MONGODB_URI,
    AUTH_SECRET: process.env.AUTH_SECRET,
    AUTH_URL: process.env.AUTH_URL || undefined,
    AVALAI_API_KEY: process.env.AVALAI_API_KEY,
    AVALAI_BASE_URL: process.env.AVALAI_BASE_URL || undefined,
    AVALAI_STT_MODEL: process.env.AVALAI_STT_MODEL || undefined,
    AVALAI_EXTRACTION_MODEL: process.env.AVALAI_EXTRACTION_MODEL || undefined,
    AVALAI_EXTRACTION_ENDPOINT: process.env.AVALAI_EXTRACTION_ENDPOINT || undefined,
    AVALAI_REQUEST_TIMEOUT_MS: process.env.AVALAI_REQUEST_TIMEOUT_MS || undefined,
    MAX_AUDIO_DURATION_SECONDS: process.env.MAX_AUDIO_DURATION_SECONDS || undefined,
    APP_TIMEZONE: process.env.APP_TIMEZONE || undefined,
    CRON_SECRET: process.env.CRON_SECRET,
    WEEKLY_REPORT_DAY: process.env.WEEKLY_REPORT_DAY || undefined,
    WEEKLY_REPORT_TIME: process.env.WEEKLY_REPORT_TIME || undefined,
    SMS_PROVIDER: process.env.SMS_PROVIDER || undefined,
    SMS_API_KEY: process.env.SMS_API_KEY,
    SMS_SENDER: process.env.SMS_SENDER || undefined,
    SMS_WEBHOOK_URL: process.env.SMS_WEBHOOK_URL,
  });

  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${issues}`);
  }

  cachedEnv = parsed.data;
  return cachedEnv;
}

export function resetEnvCacheForTests(): void {
  cachedEnv = null;
}

export function requireAvalAIConfig(): {
  apiKey: string;
  baseURL: string;
  sttModel: string;
  extractionModel: string;
  extractionEndpoint: "responses" | "chat_completions";
  timeoutMs: number;
} {
  const env = getEnv();
  if (!env.AVALAI_API_KEY) {
    throw new Error(
      "Missing required environment variable: AVALAI_API_KEY"
    );
  }
  return {
    apiKey: env.AVALAI_API_KEY,
    baseURL: env.AVALAI_BASE_URL,
    sttModel: env.AVALAI_STT_MODEL,
    extractionModel: env.AVALAI_EXTRACTION_MODEL,
    extractionEndpoint: env.AVALAI_EXTRACTION_ENDPOINT,
    timeoutMs: env.AVALAI_REQUEST_TIMEOUT_MS,
  };
}

export function requireMongoUri(): string {
  const env = getEnv();
  if (!env.MONGODB_URI) {
    throw new Error("Missing required environment variable: MONGODB_URI");
  }
  return env.MONGODB_URI;
}

export function requireAuthSecret(): string {
  const env = getEnv();
  if (env.AUTH_SECRET && env.AUTH_SECRET.length >= 32) {
    return env.AUTH_SECRET;
  }
  if (env.NODE_ENV === "test") {
    return "hesabam-test-auth-secret-minimum-32-chars!!";
  }
  throw new Error(
    "Missing or weak AUTH_SECRET (must be at least 32 characters)"
  );
}

export function requireCronSecret(): string {
  const env = getEnv();
  if (!env.CRON_SECRET || env.CRON_SECRET.length < 16) {
    throw new Error(
      "Missing or weak CRON_SECRET (must be at least 16 characters)"
    );
  }
  return env.CRON_SECRET;
}
