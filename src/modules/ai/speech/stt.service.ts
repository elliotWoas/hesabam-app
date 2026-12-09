import { toFile } from "openai";
import type { TranscriptionCreateParams } from "openai/resources/audio/transcriptions";
import { getAvalAIClient, mapAvalAIError, type AvalAIClient } from "@/lib/avalai";
import { requireAvalAIConfig } from "@/lib/env";
import { AppError } from "@/lib/errors";
import type { ValidatedAudio } from "@/modules/ai/speech/audio-validation";

export const PERSIAN_FINANCE_STT_PROMPT =
  "تراکنش مالی به زبان فارسی و واحد تومان. بانک‌ها: مهر ایران، پاسارگاد، ملت، ملی، سامان، رسالت، تجارت، صادرات، سپه، بلو. واژه‌ها: قرض، بدهی، طلب، قسط، واریز، برداشت، انتقال، تومان.";

export interface TranscriptionResult {
  text: string;
  model: string;
  latencyMs: number;
}

export interface SttProvider {
  transcribe(audio: ValidatedAudio, model?: string): Promise<TranscriptionResult>;
}

function transcriptionOptions(
  model: string
): Pick<TranscriptionCreateParams, "response_format" | "language" | "prompt" | "chunking_strategy"> {
  if (model === "gpt-4o-transcribe-diarize") {
    return { response_format: "diarized_json", chunking_strategy: "auto", language: "fa" };
  }

  if (model.startsWith("scribe_") || model === "gpt-transcribe") {
    return { response_format: "json" };
  }

  return { response_format: "json", language: "fa", prompt: PERSIAN_FINANCE_STT_PROMPT };
}

export class AvalAISttProvider implements SttProvider {
  constructor(private readonly clientFactory: () => AvalAIClient = getAvalAIClient) {}

  async transcribe(
    audio: ValidatedAudio,
    model = requireAvalAIConfig().sttModel
  ): Promise<TranscriptionResult> {
    const client = this.clientFactory();
    const startedAt = Date.now();

    try {
      const uploadable = await toFile(audio.buffer, audio.filename, {
        type: audio.mimeType,
      });

      const response = await client.audio.transcriptions.create({
        model,
        file: uploadable,
        ...transcriptionOptions(model),
      });

      const text = typeof response === "string" ? response : response.text ?? "";
      const cleaned = text.trim();

      if (!cleaned) {
        throw new AppError({
          code: "AI_EMPTY_TRANSCRIPTION",
          message: "Empty transcription returned by STT provider",
          userMessage: "صدایی در فایل ضبط‌شده تشخیص داده نشد. لطفاً واضح‌تر صحبت کنید.",
          statusCode: 422,
          retryable: false,
        });
      }

      return {
        text: cleaned,
        model,
        latencyMs: Date.now() - startedAt,
      };
    } catch (err) {
      throw mapAvalAIError(err, "stt");
    }
  }
}
