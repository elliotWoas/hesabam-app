import { okJson, withApiHandler } from "@/lib/api-handler";
import { getEnv } from "@/lib/env";
import { ValidationError } from "@/lib/errors";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getAccountContext } from "@/modules/accounts/account.service";
import { DEVELOPMENT_STT_MODELS } from "@/modules/ai/speech/stt-models";
import { traceVoiceRequest, type VoiceTrace } from "@/modules/ai/voice-trace";
import { processVoiceToDrafts } from "@/modules/ai/voice.service";
import { requireAuthenticatedUser } from "@/modules/auth/session";
import { getOpenDebtContext } from "@/modules/debts/debt.service";

export const POST = withApiHandler((request) =>
  traceVoiceRequest("parse", (trace) => parseVoice(request, trace))
);

async function parseVoice(request: Request, trace: VoiceTrace) {
  const session = await trace("auth", requireAuthenticatedUser);

  enforceRateLimit({
    key: `voice:parse:${session.userId}`,
    limit: 20,
    windowMs: 60_000,
  });

  const formData = await trace("upload", async () => {
    try {
      return await request.formData();
    } catch {
      throw new ValidationError("درخواست ارسال صدا معتبر نیست.");
    }
  });

  const audioEntry = formData.get("audio");
  if (!(audioEntry instanceof File)) {
    throw new ValidationError("فایل صوتی ارسال نشده است.");
  }

  const sttModel = formData.get("sttModel");
  if (
    sttModel !== null &&
    (getEnv().NODE_ENV !== "development" ||
      !DEVELOPMENT_STT_MODELS.some((model) => model === sttModel))
  ) {
    throw new ValidationError("مدل تبدیل گفتار برای این درخواست مجاز نیست.");
  }

  const durationRaw = formData.get("durationSeconds");
  let reportedDurationSeconds: number | null = null;
  if (typeof durationRaw === "string" && durationRaw.trim()) {
    const num = Number(durationRaw);
    if (!Number.isFinite(num)) {
      throw new ValidationError("مدت زمان فایل صوتی معتبر نیست.");
    }
    reportedDurationSeconds = num;
  }

  const [accounts, debts] = await trace("context", () =>
    Promise.all([getAccountContext(session.userId), getOpenDebtContext(session.userId)])
  );

  const result = await processVoiceToDrafts({
    audioFile: audioEntry,
    reportedDurationSeconds,
    sttModel: typeof sttModel === "string" ? sttModel : undefined,
    accounts,
    debts,
    trace,
  });

  return okJson(result);
}
