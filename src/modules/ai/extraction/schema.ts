import { TRANSACTION_TYPES } from "@/types/finance";

export const EXTRACTION_SCHEMA_NAME = "hesabam_financial_extraction_v1";

/**
 * Strict JSON Schema compatible with AvalAI /v1/responses (text.format) and
 * /v1/chat/completions (response_format).
 */
export const EXTRACTION_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["transactions", "questions", "needsClarification"],
  properties: {
    transactions: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "type",
          "amount",
          "sourceAccount",
          "destinationAccount",
          "category",
          "description",
          "counterparty",
          "occurredAt",
          "dueDate",
          "relatedDebtReference",
          "sourceText",
          "issues",
        ],
        properties: {
          type: {
            type: "string",
            enum: [...TRANSACTION_TYPES],
          },
          amount: {
            type: ["integer", "null"],
            description: "Positive integer amount in Iranian Tomans, or null if ambiguous/missing.",
          },
          sourceAccount: {
            type: ["string", "null"],
            description: "Account name from which money left, or null.",
          },
          destinationAccount: {
            type: ["string", "null"],
            description: "Account name into which money entered, or null.",
          },
          category: {
            type: ["string", "null"],
            description: "Short Persian category label such as خوراکی، حمل‌ونقل، قرض، حقوق.",
          },
          description: {
            type: "string",
            description: "Concise Persian description of the event.",
          },
          counterparty: {
            type: ["string", "null"],
            description: "Person or business involved, or null.",
          },
          occurredAt: {
            type: ["string", "null"],
            description: "YYYY-MM-DD date in reference timezone when explicitly mentioned, otherwise null.",
          },
          dueDate: {
            type: ["string", "null"],
            description: "YYYY-MM-DD due date for debt/receivable when mentioned, otherwise null.",
          },
          relatedDebtReference: {
            type: ["string", "null"],
            description: "Matching debt id from context only if unambiguous, otherwise null.",
          },
          sourceText: {
            type: "string",
            description: "Relevant Persian phrase from transcript for user comparison.",
          },
          issues: {
            type: "array",
            items: { type: "string" },
            description: "Concise Persian messages describing missing or ambiguous fields.",
          },
        },
      },
    },
    questions: {
      type: "array",
      items: { type: "string" },
      description: "Concise Persian clarification questions for the user.",
    },
    needsClarification: {
      type: "boolean",
    },
  },
} as const;
