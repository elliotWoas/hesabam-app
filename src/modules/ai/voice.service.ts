import { getEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { getZonedDateString } from "@/lib/persian";
import {
  AvalAIExtractionProvider,
  type ExtractionProvider,
} from "@/modules/ai/extraction/extraction.service";
import { validateUploadedAudio } from "@/modules/ai/speech/audio-validation";
import {
  AvalAISttProvider,
  type SttProvider,
} from "@/modules/ai/speech/stt.service";
import { runVoiceStep, type VoiceTrace } from "@/modules/ai/voice-trace";
import { enrichDraftTransaction } from "@/modules/transactions/validation";
import type {
  AccountContextItem,
  DebtContextItem,
  VoiceParseResult,
} from "@/types/finance";

export interface VoicePipelineDeps {
  sttProvider?: SttProvider;
  extractionProvider?: ExtractionProvider;
}

export async function processVoiceToDrafts(params: {
  audioFile: File;
  reportedDurationSeconds?: number | null;
  sttModel?: string;
  accounts: AccountContextItem[];
  debts: DebtContextItem[];
  referenceDate?: string;
  trace?: VoiceTrace;
  deps?: VoicePipelineDeps;
}): Promise<VoiceParseResult> {
  const env = getEnv();
  const trace = params.trace ?? runVoiceStep;
  const sttProvider = params.deps?.sttProvider ?? new AvalAISttProvider();
  const extractionProvider =
    params.deps?.extractionProvider ?? new AvalAIExtractionProvider();

  const validatedAudio = await trace("audio_validation", () =>
    validateUploadedAudio({
      file: params.audioFile,
      reportedDurationSeconds: params.reportedDurationSeconds ?? null,
      maxDurationSeconds: env.MAX_AUDIO_DURATION_SECONDS,
    })
  );

  const transcription = await trace(
    "stt",
    () => sttProvider.transcribe(validatedAudio, params.sttModel),
    `model=${params.sttModel ?? env.AVALAI_STT_MODEL} bytes=${validatedAudio.sizeBytes} timeout_ms=${env.AVALAI_REQUEST_TIMEOUT_MS}`
  );

  const extracted = await extractFromTranscript({
    transcript: transcription.text,
    accounts: params.accounts,
    debts: params.debts,
    referenceDate: params.referenceDate,
    trace,
    deps: { extractionProvider },
  }).catch((error: unknown) => {
    if (!(error instanceof AppError) || !error.retryable) throw error;

    throw new AppError({
      code: error.code,
      message: error.message,
      userMessage: error.userMessage,
      statusCode: error.statusCode,
      retryable: true,
      details: {
        ...error.details,
        transcribedAudio: {
          transcript: transcription.text,
          sttModel: transcription.model,
          sttLatencyMs: transcription.latencyMs,
        },
      },
      cause: error,
    });
  });

  return {
    ...extracted,
    metrics: {
      ...extracted.metrics,
      sttModel: transcription.model,
      sttLatencyMs: transcription.latencyMs,
      audioBytes: validatedAudio.sizeBytes,
    },
  };
}

export async function extractFromTranscript(params: {
  transcript: string;
  accounts: AccountContextItem[];
  debts: DebtContextItem[];
  referenceDate?: string;
  trace?: VoiceTrace;
  deps?: Pick<VoicePipelineDeps, "extractionProvider">;
}): Promise<VoiceParseResult> {
  const env = getEnv();
  const trace = params.trace ?? runVoiceStep;
  const extractionProvider =
    params.deps?.extractionProvider ?? new AvalAIExtractionProvider();

  const referenceDate =
    params.referenceDate ?? getZonedDateString(new Date(), env.APP_TIMEZONE);

  const extraction = await trace(
    "extraction",
    () => extractionProvider.extract({
      transcript: params.transcript,
      accounts: params.accounts,
      debts: params.debts,
      referenceDate,
      timezone: env.APP_TIMEZONE,
    }),
    `model=${env.AVALAI_EXTRACTION_MODEL} endpoint=${env.AVALAI_EXTRACTION_ENDPOINT} timeout_ms=${env.AVALAI_REQUEST_TIMEOUT_MS}`
  );

  const drafts = extraction.data.transactions.map((tx, idx) =>
    enrichDraftTransaction(tx, idx, params.accounts, params.debts)
  );

  const needsClarification =
    extraction.data.needsClarification ||
    drafts.some((d) => !d.readyToConfirm);

  return {
    transcript: params.transcript,
    drafts,
    questions: extraction.data.questions,
    needsClarification,
    metrics: {
      sttModel: "transcript-only",
      extractionModel: extraction.model,
      sttLatencyMs: 0,
      extractionLatencyMs: extraction.latencyMs,
      tokenUsage: extraction.tokenUsage,
    },
  };
}
