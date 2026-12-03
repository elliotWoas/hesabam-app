import { okJson, withApiHandler } from "@/lib/api-handler";
import { ValidationError } from "@/lib/errors";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getAccountContext } from "@/modules/accounts/account.service";
import { processVoiceToDrafts } from "@/modules/ai/voice.service";
import { requireAuthenticatedUser } from "@/modules/auth/session";
import { getOpenDebtContext } from "@/modules/debts/debt.service";

export const POST = withApiHandler(async (request) => {
  const session = await requireAuthenticatedUser();

  enforceRateLimit({
    key: `voice:parse:${session.userId}`,
    limit: 20,
    windowMs: 60_000,
  });

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    throw new ValidationError("درخواست ارسال صدا معتبر نیست.");
  }

  const audioEntry = formData.get("audio");
  if (!(audioEntry instanceof File)) {
    throw new ValidationError("فایل صوتی ارسال نشده است.");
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

  const [accounts, debts] = await Promise.all([
    getAccountContext(session.userId),
    getOpenDebtContext(session.userId),
  ]);

  const result = await processVoiceToDrafts({
    audioFile: audioEntry,
    reportedDurationSeconds,
    accounts,
    debts,
  });

  return okJson(result);
});
