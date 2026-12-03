import { z } from "zod";
import { parseCanonicalDate } from "@/lib/persian";
import { matchAccountName } from "@/modules/accounts/account-matching";
import { matchExistingDebt } from "@/modules/debts/debt-matching";
import {
  CONFIRMED_TRANSACTION_TYPES,
  TRANSACTION_TYPES,
  type AccountContextItem,
  type DebtContextItem,
  type EnrichedTransactionDraft,
  type ExtractionResponse,
  type ExtractionTransactionDraft,
  type TransactionType,
} from "@/types/finance";

export const MAX_TOMAN_AMOUNT = 1_000_000_000_000; // 1 trillion Toman (well within Number.MAX_SAFE_INTEGER)

const NullableShortString = z.string().trim().min(1).max(120).nullable();
const NullableDateString = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .refine((val) => parseCanonicalDate(val) !== null, {
    message: "Invalid date format",
  })
  .nullable();

/**
 * Level A: Structural validation of untrusted AI extraction output.
 */
export const ExtractionTransactionDraftSchema = z
  .object({
    type: z.enum(TRANSACTION_TYPES),
    amount: z
      .number()
      .int()
      .positive()
      .max(MAX_TOMAN_AMOUNT)
      .nullable(),
    sourceAccount: NullableShortString,
    destinationAccount: NullableShortString,
    category: z.string().trim().min(1).max(60).nullable(),
    description: z.string().trim().min(1).max(240),
    counterparty: NullableShortString,
    occurredAt: NullableDateString,
    dueDate: NullableDateString,
    relatedDebtReference: NullableShortString,
    sourceText: z.string().trim().max(400),
    issues: z.array(z.string().trim().min(1).max(200)).max(10),
  })
  .strict();

export const ExtractionResponseSchema = z
  .object({
    transactions: z.array(ExtractionTransactionDraftSchema).max(25),
    questions: z.array(z.string().trim().min(1).max(240)).max(15),
    needsClarification: z.boolean(),
  })
  .strict();

/**
 * Level B: Strict validation for user-confirmed transactions prior to MongoDB persistence.
 */
export const ConfirmedTransactionInputSchema = z
  .object({
    type: z.enum(CONFIRMED_TRANSACTION_TYPES),
    amount: z.number().int().positive().max(MAX_TOMAN_AMOUNT),
    sourceAccountId: z.string().trim().min(1).max(64).nullable().optional().default(null),
    destinationAccountId: z.string().trim().min(1).max(64).nullable().optional().default(null),
    category: z.string().trim().max(60).nullable().optional().default(null),
    description: z.string().trim().min(1, "شرح تراکنش الزامی است.").max(240),
    counterparty: z.string().trim().max(120).nullable().optional().default(null),
    occurredAt: z
      .string()
      .trim()
      .refine((v) => parseCanonicalDate(v) !== null, "تاریخ تراکنش معتبر نیست."),
    dueDate: NullableDateString.optional().default(null),
    relatedDebtId: z.string().trim().min(1).max(64).nullable().optional().default(null),
  })
  .strict()
  .superRefine((tx, ctx) => {
    const req = getAccountDirectionRequirements(tx.type);
    if (req.requiresSource && !tx.sourceAccountId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["sourceAccountId"],
        message: "حساب مبدأ برای این نوع تراکنش الزامی است.",
      });
    }
    if (req.requiresDestination && !tx.destinationAccountId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["destinationAccountId"],
        message: "حساب مقصد برای این نوع تراکنش الزامی است.",
      });
    }
    if (
      tx.type === "transfer" &&
      tx.sourceAccountId &&
      tx.destinationAccountId &&
      tx.sourceAccountId === tx.destinationAccountId
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["destinationAccountId"],
        message: "حساب مبدأ و مقصد انتقال نمی‌توانند یکسان باشند.",
      });
    }
    if (
      (tx.type === "borrowed" ||
        tx.type === "lent" ||
        tx.type === "debt_created" ||
        tx.type === "receivable_created") &&
      (!tx.counterparty || !tx.counterparty.trim())
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["counterparty"],
        message: "نام طرف حساب برای قرض یا بدهی الزامی است.",
      });
    }
    if (
      (tx.type === "debt_repayment" || tx.type === "receivable_repayment") &&
      !tx.relatedDebtId
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["relatedDebtId"],
        message: "انتخاب بدهی یا طلب مرتبط الزامی است.",
      });
    }
  });

export const ConfirmBatchSchema = z
  .object({
    idempotencyKey: z.string().trim().min(8).max(128),
    transactions: z
      .array(ConfirmedTransactionInputSchema)
      .min(1, "حداقل یک تراکنش برای ثبت لازم است.")
      .max(25),
  })
  .strict();

export type ConfirmedTransactionInput = z.infer<typeof ConfirmedTransactionInputSchema>;
export type ConfirmBatchInput = z.infer<typeof ConfirmBatchSchema>;

export function getAccountDirectionRequirements(type: TransactionType): {
  requiresSource: boolean;
  requiresDestination: boolean;
} {
  switch (type) {
    case "expense":
    case "lent":
    case "debt_repayment":
      return { requiresSource: true, requiresDestination: false };
    case "income":
    case "borrowed":
    case "receivable_repayment":
      return { requiresSource: false, requiresDestination: true };
    case "transfer":
      return { requiresSource: true, requiresDestination: true };
    case "debt_created":
    case "receivable_created":
    case "unknown":
      return { requiresSource: false, requiresDestination: false };
  }
}

export function validateExtractionResponse(raw: unknown): ExtractionResponse {
  return ExtractionResponseSchema.parse(raw);
}

export function enrichDraftTransaction(
  draft: ExtractionTransactionDraft,
  index: number,
  accounts: AccountContextItem[],
  debts: DebtContextItem[]
): EnrichedTransactionDraft {
  const sourceMatch = matchAccountName(draft.sourceAccount, accounts);
  const destMatch = matchAccountName(draft.destinationAccount, accounts);
  const debtMatch = matchExistingDebt(
    draft.type,
    draft.counterparty,
    draft.relatedDebtReference,
    debts
  );

  const validationIssues: string[] = [...draft.issues];
  const req = getAccountDirectionRequirements(draft.type);

  if (draft.type === "unknown") {
    validationIssues.push("نوع تراکنش مشخص نیست و نیاز به انتخاب کاربر دارد.");
  }
  if (draft.amount === null || !Number.isInteger(draft.amount) || draft.amount <= 0) {
    validationIssues.push("مبلغ دقیق به تومان مشخص نیست و باید تأیید یا اصلاح شود.");
  }

  if (req.requiresSource && !sourceMatch.selectedId) {
    if (sourceMatch.candidates.length > 1) {
      validationIssues.push("چند حساب با این نام پیدا شد؛ لطفاً حساب مبدأ را انتخاب کنید.");
    } else if (draft.sourceAccount) {
      validationIssues.push(`حساب «${draft.sourceAccount}» در حساب‌های شما پیدا نشد.`);
    } else {
      validationIssues.push("حساب مبدأ مشخص نشده است.");
    }
  }

  if (req.requiresDestination && !destMatch.selectedId) {
    if (destMatch.candidates.length > 1) {
      validationIssues.push("چند حساب با این نام پیدا شد؛ لطفاً حساب مقصد را انتخاب کنید.");
    } else if (draft.destinationAccount) {
      validationIssues.push(`حساب «${draft.destinationAccount}» در حساب‌های شما پیدا نشد.`);
    } else {
      validationIssues.push("حساب مقصد مشخص نشده است.");
    }
  }

  if (
    draft.type === "transfer" &&
    sourceMatch.selectedId &&
    destMatch.selectedId &&
    sourceMatch.selectedId === destMatch.selectedId
  ) {
    validationIssues.push("حساب مبدأ و مقصد انتقال نمی‌توانند یکسان باشند.");
  }

  if (
    (draft.type === "borrowed" ||
      draft.type === "lent" ||
      draft.type === "debt_created" ||
      draft.type === "receivable_created") &&
    !draft.counterparty
  ) {
    validationIssues.push("نام طرف حساب مشخص نشده است.");
  }

  if (
    (draft.type === "debt_repayment" || draft.type === "receivable_repayment") &&
    !debtMatch.selectedId
  ) {
    if (debtMatch.candidates.length > 1) {
      validationIssues.push("چند بدهی یا طلب مشابه وجود دارد؛ لطفاً مورد دقیق را انتخاب کنید.");
    } else {
      validationIssues.push("بدهی یا طلب مرتبط پیدا نشد؛ لطفاً دستی انتخاب کنید.");
    }
  }

  const dedupedIssues = [...new Set(validationIssues)];

  return {
    ...draft,
    draftId: `draft-${index + 1}`,
    sourceAccountId: sourceMatch.selectedId,
    sourceAccountMatches: sourceMatch.candidates,
    destinationAccountId: destMatch.selectedId,
    destinationAccountMatches: destMatch.candidates,
    relatedDebtId: debtMatch.selectedId,
    debtMatches: debtMatch.candidates,
    validationIssues: dedupedIssues,
    readyToConfirm: dedupedIssues.length === 0 && draft.type !== "unknown",
  };
}
