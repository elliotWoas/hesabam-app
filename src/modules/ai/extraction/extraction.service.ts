import { getAvalAIClient, mapAvalAIError, type AvalAIClient } from "@/lib/avalai";
import { requireAvalAIConfig } from "@/lib/env";
import { AppError } from "@/lib/errors";
import {
  buildExtractionUserPrompt,
  EXTRACTION_PROMPT_VERSION,
  FINANCIAL_EXTRACTION_SYSTEM_PROMPT,
} from "@/modules/ai/extraction/prompt";
import {
  EXTRACTION_JSON_SCHEMA,
  EXTRACTION_SCHEMA_NAME,
} from "@/modules/ai/extraction/schema";
import { validateExtractionResponse } from "@/modules/transactions/validation";
import type {
  AccountContextItem,
  DebtContextItem,
  ExtractionResponse,
} from "@/types/finance";

export interface ExtractionInput {
  transcript: string;
  accounts: AccountContextItem[];
  debts: DebtContextItem[];
  referenceDate: string;
  timezone: string;
}

export interface ExtractionOutput {
  data: ExtractionResponse;
  model: string;
  endpoint: "responses" | "chat_completions";
  promptVersion: string;
  latencyMs: number;
  tokenUsage?: {
    inputTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
  };
}

export interface ExtractionProvider {
  extract(input: ExtractionInput): Promise<ExtractionOutput>;
}

function parseJsonStrict(rawText: string): unknown {
  const trimmed = rawText.trim();
  // Strip accidental markdown code fences if a fallback json_object model emits them
  const withoutFences = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  return JSON.parse(withoutFences);
}

export class AvalAIExtractionProvider implements ExtractionProvider {
  constructor(private readonly clientFactory: () => AvalAIClient = getAvalAIClient) {}

  async extract(input: ExtractionInput): Promise<ExtractionOutput> {
    const cfg = requireAvalAIConfig();
    const client = this.clientFactory();
    const startedAt = Date.now();
    const useLowReasoning = /^gpt-5-nano(?:-|$)/.test(cfg.extractionModel);

    const userPrompt = buildExtractionUserPrompt(input);

    try {
      let rawJsonText = "";
      let tokenUsage: ExtractionOutput["tokenUsage"];

      if (cfg.extractionEndpoint === "responses") {
        const response = await client.responses.create({
          model: cfg.extractionModel,
          ...(useLowReasoning ? { reasoning: { effort: "low" } } : {}),
          instructions: FINANCIAL_EXTRACTION_SYSTEM_PROMPT,
          input: userPrompt,
          text: {
            format: {
              type: "json_schema",
              name: EXTRACTION_SCHEMA_NAME,
              strict: true,
              schema: EXTRACTION_JSON_SCHEMA as unknown as Record<string, unknown>,
            },
          },
        });

        if (response.status && response.status !== "completed") {
          throw new AppError({
            code: "AI_INVALID_OUTPUT",
            message: `Responses API status not completed: ${response.status}`,
            userMessage: "تحلیل پیام ناقص ماند. لطفاً دوباره تلاش کنید.",
            statusCode: 502,
            retryable: true,
          });
        }

        // Check for safety refusal items
        for (const item of response.output ?? []) {
          if (item.type === "message") {
            for (const part of item.content ?? []) {
              if (part.type === "refusal") {
                throw new AppError({
                  code: "AI_INVALID_OUTPUT",
                  message: "Model refused extraction request",
                  userMessage: "مدل نتوانست این متن را به تراکنش مالی تبدیل کند.",
                  statusCode: 422,
                  retryable: false,
                });
              }
            }
          }
        }

        rawJsonText = response.output_text ?? "";
        if (response.usage) {
          tokenUsage = {
            inputTokens: response.usage.input_tokens,
            outputTokens: response.usage.output_tokens,
            totalTokens: response.usage.total_tokens,
          };
        }
      } else {
        const completion = await client.chat.completions.create({
          model: cfg.extractionModel,
          ...(useLowReasoning ? { reasoning_effort: "low" } : { temperature: 0 }),
          messages: [
            { role: "system", content: FINANCIAL_EXTRACTION_SYSTEM_PROMPT },
            { role: "user", content: userPrompt },
          ],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: EXTRACTION_SCHEMA_NAME,
              strict: true,
              schema: EXTRACTION_JSON_SCHEMA as unknown as Record<string, unknown>,
            },
          },
        });

        const message = completion.choices[0]?.message;
        if (message?.refusal) {
          throw new AppError({
            code: "AI_INVALID_OUTPUT",
            message: "Chat completion refused extraction request",
            userMessage: "مدل نتوانست این متن را به تراکنش مالی تبدیل کند.",
            statusCode: 422,
            retryable: false,
          });
        }

        rawJsonText = message?.content ?? "";
        if (completion.usage) {
          tokenUsage = {
            inputTokens: completion.usage.prompt_tokens,
            outputTokens: completion.usage.completion_tokens,
            totalTokens: completion.usage.total_tokens,
          };
        }
      }

      if (!rawJsonText.trim()) {
        throw new AppError({
          code: "AI_INVALID_OUTPUT",
          message: "Empty JSON payload from extraction model",
          userMessage: "خروجی معتبری از تحلیل متن دریافت نشد. لطفاً دوباره تلاش کنید.",
          statusCode: 502,
          retryable: true,
        });
      }

      let parsedUnknown: unknown;
      try {
        parsedUnknown = parseJsonStrict(rawJsonText);
      } catch (jsonErr) {
        throw new AppError({
          code: "AI_INVALID_OUTPUT",
          message: "Invalid JSON returned by extraction model",
          userMessage: "پاسخ مدل هوش مصنوعی ساختار JSON معتبر نداشت. دوباره تلاش کنید.",
          statusCode: 502,
          retryable: true,
          cause: jsonErr,
        });
      }

      let validated: ExtractionResponse;
      try {
        validated = validateExtractionResponse(parsedUnknown);
      } catch (zodErr) {
        throw new AppError({
          code: "AI_INVALID_OUTPUT",
          message: "Extraction response failed Zod schema validation",
          userMessage: "ساختار داده‌های استخراج‌شده معتبر نبود. دوباره تلاش کنید.",
          statusCode: 502,
          retryable: true,
          cause: zodErr,
        });
      }

      return {
        data: validated,
        model: cfg.extractionModel,
        endpoint: cfg.extractionEndpoint,
        promptVersion: EXTRACTION_PROMPT_VERSION,
        latencyMs: Date.now() - startedAt,
        tokenUsage,
      };
    } catch (err) {
      throw mapAvalAIError(err, "extraction");
    }
  }
}
