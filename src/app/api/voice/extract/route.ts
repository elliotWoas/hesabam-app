import { z } from "zod";
import { okJson, parseJsonBody, withApiHandler } from "@/lib/api-handler";
import { ValidationError } from "@/lib/errors";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getAccountContext } from "@/modules/accounts/account.service";
import { traceVoiceRequest, type VoiceTrace } from "@/modules/ai/voice-trace";
import { extractFromTranscript } from "@/modules/ai/voice.service";
import { requireAuthenticatedUser } from "@/modules/auth/session";
import { getOpenDebtContext } from "@/modules/debts/debt.service";

const ExtractBodySchema = z
  .object({
    transcript: z
      .string()
      .trim()
      .min(2, "متن پیام بسیار کوتاه است.")
      .max(4000, "متن پیام بیش از حد طولانی است."),
  })
  .strict();

export const POST = withApiHandler((request) =>
  traceVoiceRequest("extract", (trace) => parseTranscript(request, trace))
);

async function parseTranscript(request: Request, trace: VoiceTrace) {
  const session = await trace("auth", requireAuthenticatedUser);

  enforceRateLimit({
    key: `voice:extract:${session.userId}`,
    limit: 30,
    windowMs: 60_000,
  });

  const rawBody = await trace("read_text", () => parseJsonBody(request));
  const parsed = ExtractBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "متن واردشده معتبر نیست."
    );
  }

  const [accounts, debts] = await trace("context", () =>
    Promise.all([getAccountContext(session.userId), getOpenDebtContext(session.userId)])
  );

  const result = await extractFromTranscript({
    transcript: parsed.data.transcript,
    accounts,
    debts,
    trace,
  });

  return okJson(result);
}
