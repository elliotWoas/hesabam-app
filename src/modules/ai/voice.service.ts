import { getEnv } from "@/lib/env";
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
  accounts: AccountContextItem[];
  debts: DebtContextItem[];
  referenceDate?: string;
  deps?: VoicePipelineDeps;
}): Promise<VoiceParseResult> {
  const env = getEnv();
  const sttProvider = params.deps?.sttProvider ?? new AvalAISttProvider();
  const extractionProvider =
    params.deps?.extractionProvider ?? new AvalAIExtractionProvider();

  const validatedAudio = await validateUploadedAudio({
    file: params.audioFile,
    reportedDurationSeconds: params.reportedDurationSeconds ?? null,
    maxDurationSeconds: env.MAX_AUDIO_DURATION_SECONDS,
  });

  const transcription = await sttProvider.transcribe(validatedAudio);

  const extracted = await extractFromTranscript({
    transcript: transcription.text,
    accounts: params.accounts,
    debts: params.debts,
    referenceDate: params.referenceDate,
    deps: { extractionProvider },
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
  deps?: Pick<VoicePipelineDeps, "extractionProvider">;
}): Promise<VoiceParseResult> {
  const env = getEnv();
  const extractionProvider =
    params.deps?.extractionProvider ?? new AvalAIExtractionProvider();

  const referenceDate =
    params.referenceDate ?? getZonedDateString(new Date(), env.APP_TIMEZONE);

  const extraction = await extractionProvider.extract({
    transcript: params.transcript,
    accounts: params.accounts,
    debts: params.debts,
    referenceDate,
    timezone: env.APP_TIMEZONE,
  });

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
