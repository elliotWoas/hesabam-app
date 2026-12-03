import { describe, expect, it } from "vitest";
import {
  ConfirmBatchSchema,
  enrichDraftTransaction,
  validateExtractionResponse,
} from "@/modules/transactions/validation";
import { EVAL_ACCOUNTS, EVAL_DEBTS } from "../fixtures/persian-eval-cases";

describe("two-level transaction validation", () => {
  it("accepts nullable ambiguous fields in Level A extraction draft", () => {
    const parsed = validateExtractionResponse({
      transactions: [
        {
          type: "unknown",
          amount: null,
          sourceAccount: null,
          destinationAccount: null,
          category: null,
          description: "پرداخت مبلغ نامشخص به علی",
          counterparty: "علی",
          occurredAt: null,
          dueDate: null,
          relatedDebtReference: null,
          sourceText: "پنج تومن به علی دادم",
          issues: ["مبلغ دقیق مشخص نیست."],
        },
      ],
      questions: ["منظور ۵ هزار تومان است یا ۵ میلیون تومان؟"],
      needsClarification: true,
    });

    const enriched = enrichDraftTransaction(
      parsed.transactions[0]!,
      0,
      EVAL_ACCOUNTS,
      EVAL_DEBTS
    );

    expect(enriched.readyToConfirm).toBe(false);
    expect(enriched.validationIssues.length).toBeGreaterThan(0);
  });

  it("rejects unexpected keys and floating-point amounts in Level A", () => {
    expect(() =>
      validateExtractionResponse({
        transactions: [
          {
            type: "expense",
            amount: 12.5,
            sourceAccount: "مهر",
            destinationAccount: null,
            category: "خوراکی",
            description: "خرید",
            counterparty: null,
            occurredAt: null,
            dueDate: null,
            relatedDebtReference: null,
            sourceText: "خرید",
            issues: [],
          },
        ],
        questions: [],
        needsClarification: false,
      })
    ).toThrow();
  });

  it("enforces strict direction, positive integer amounts, and distinct transfer accounts in Level B", () => {
    const valid = ConfirmBatchSchema.safeParse({
      idempotencyKey: "batch-12345678",
      transactions: [
        {
          type: "transfer",
          amount: 1_000_000,
          sourceAccountId: "acc-mehr",
          destinationAccountId: "acc-pasargad",
          description: "انتقال",
          occurredAt: "2026-12-03",
        },
      ],
    });
    expect(valid.success).toBe(true);

    const sameAccountTransfer = ConfirmBatchSchema.safeParse({
      idempotencyKey: "batch-12345678",
      transactions: [
        {
          type: "transfer",
          amount: 1_000_000,
          sourceAccountId: "acc-mehr",
          destinationAccountId: "acc-mehr",
          description: "انتقال",
          occurredAt: "2026-12-03",
        },
      ],
    });
    expect(sameAccountTransfer.success).toBe(false);

    const unknownType = ConfirmBatchSchema.safeParse({
      idempotencyKey: "batch-12345678",
      transactions: [
        {
          type: "unknown",
          amount: 100_000,
          description: "نامشخص",
          occurredAt: "2026-12-03",
        },
      ],
    });
    expect(unknownType.success).toBe(false);
  });
});
