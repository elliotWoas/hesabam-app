import { toFile } from "openai";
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
  transcribe(audio: ValidatedAudio): Promise<TranscriptionResult>;
}

function supportsPromptParameter(model: string): boolean {
  return !model.startsWith("scribe_");
}

function supportsPersianLanguageCode(model: string): boolean {
  return !model.startsWith("scribe_");
}

export class AvalAISttProvider implements SttProvider {
  constructor(private readonly clientFactory: () => AvalAIClient = getAvalAIClient) {}

  async transcribe(audio: ValidatedAudio): Promise<TranscriptionResult> {
    const cfg = requireAvalAIConfig();
    const client = this.clientFactory();
    const startedAt = Date.now();

    try {
      const uploadable = await toFile(audio.buffer, audio.filename, {
        type: audio.mimeType,
      });

      const response = await client.audio.transcriptions.create({
        model: cfg.sttModel,
        file: uploadable,
        response_format: "json",
        ...(supportsPersianLanguageCode(cfg.sttModel) ? { language: "fa" } : {}),
        ...(supportsPromptParameter(cfg.sttModel)
          ? { prompt: PERSIAN_FINANCE_STT_PROMPT }
          : {}),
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
        model: cfg.sttModel,
        latencyMs: Date.now() - startedAt,
      };
    } catch (err) {
      throw mapAvalAIError(err, "stt");
    }
  }
}
