import crypto from "node:crypto";
import { Types, type ClientSession } from "mongoose";
import { z } from "zod";
import {
  AuthorizationError,
  ConflictError,
  NotFoundError,
  ValidationError,
} from "@/lib/errors";
import { connectToDatabase, runInTransaction } from "@/lib/mongodb";
import { parseCanonicalDate } from "@/lib/persian";
import { AccountModel } from "@/modules/accounts/account.model";
import { DebtModel } from "@/modules/debts/debt.model";
import { IdempotencyModel } from "@/modules/transactions/idempotency.model";
import {
  TransactionModel,
  type TransactionDocument,
} from "@/modules/transactions/transaction.model";
import {
  ConfirmBatchSchema,
  MAX_TOMAN_AMOUNT,
  type ConfirmedTransactionInput,
} from "@/modules/transactions/validation";
import {
  CONFIRMED_TRANSACTION_TYPES,
  CURRENCY_TOMAN,
  type ConfirmedTransactionType,
  type DebtDirection,
  type DebtStatus,
} from "@/types/finance";

export interface TransactionDto {
  id: string;
  type: ConfirmedTransactionType;
  amount: number;
  currency: typeof CURRENCY_TOMAN;
  sourceAccountId: string | null;
  destinationAccountId: string | null;
  category: string | null;
  description: string;
  counterparty: string | null;
  occurredAt: string;
  dueDate: string | null;
  relatedDebtId: string | null;
  batchId: string;
  createdAt: string;
}

export interface ConfirmBatchResult {
  batchId: string;
  replayed: boolean;
  transactions: TransactionDto[];
}

function toDto(doc: {
  _id: Types.ObjectId;
  type: ConfirmedTransactionType;
  amount: number;
  currency: typeof CURRENCY_TOMAN;
  sourceAccountId: Types.ObjectId | null;
  destinationAccountId: Types.ObjectId | null;
  category: string | null;
  description: string;
  counterparty: string | null;
  occurredAt: Date;
  dueDate: Date | null;
  relatedDebtId: Types.ObjectId | null;
  batchId: string;
  createdAt: Date;
}): TransactionDto {
  return {
    id: String(doc._id),
    type: doc.type,
    amount: doc.amount,
    currency: doc.currency,
    sourceAccountId: doc.sourceAccountId ? String(doc.sourceAccountId) : null,
    destinationAccountId: doc.destinationAccountId
      ? String(doc.destinationAccountId)
      : null,
    category: doc.category ?? null,
    description: doc.description,
    counterparty: doc.counterparty ?? null,
    occurredAt: doc.occurredAt.toISOString(),
    dueDate: doc.dueDate ? doc.dueDate.toISOString() : null,
    relatedDebtId: doc.relatedDebtId ? String(doc.relatedDebtId) : null,
    batchId: doc.batchId,
    createdAt: doc.createdAt.toISOString(),
  };
}

function computePayloadHash(transactions: ConfirmedTransactionInput[]): string {
  const canonical = transactions.map((t) => ({
    type: t.type,
    amount: t.amount,
    sourceAccountId: t.sourceAccountId ?? null,
    destinationAccountId: t.destinationAccountId ?? null,
    category: t.category ?? null,
    description: t.description,
    counterparty: t.counterparty ?? null,
    occurredAt: t.occurredAt,
    dueDate: t.dueDate ?? null,
    relatedDebtId: t.relatedDebtId ?? null,
  }));
  return crypto
    .createHash("sha256")
    .update(JSON.stringify(canonical))
    .digest("hex");
}

function debtDirectionForCreationType(
  type: ConfirmedTransactionType
): DebtDirection | null {
  if (type === "borrowed" || type === "debt_created") return "owed_by_me";
  if (type === "lent" || type === "receivable_created") return "owed_to_me";
  return null;
}

function computeDebtStatus(
  remainingAmount: number,
  originalAmount: number
): DebtStatus {
  if (remainingAmount <= 0) return "settled";
  if (remainingAmount < originalAmount) return "partial";
  return "open";
}

function isDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    (err as { code?: number }).code === 11000
  );
}

async function verifyOwnedAccounts(
  userObjectId: Types.ObjectId,
  transactions: ConfirmedTransactionInput[],
  session: ClientSession | null
): Promise<void> {
  const ids = new Set<string>();
  for (const tx of transactions) {
    if (tx.sourceAccountId) ids.add(tx.sourceAccountId);
    if (tx.destinationAccountId) ids.add(tx.destinationAccountId);
  }
  if (ids.size === 0) return;

  const objectIds: Types.ObjectId[] = [];
  for (const id of ids) {
    if (!Types.ObjectId.isValid(id)) {
      throw new ValidationError("شناسه حساب معتبر نیست.");
    }
    objectIds.push(new Types.ObjectId(id));
  }

  const ownedCount = await AccountModel.countDocuments({
    _id: { $in: objectIds },
    userId: userObjectId,
    isArchived: false,
  }).session(session);

  if (ownedCount !== objectIds.length) {
    throw new AuthorizationError("حساب انتخاب‌شده معتبر نیست یا متعلق به شما نیست.");
  }
}

export async function confirmTransactionBatch(
  userId: string,
  rawInput: unknown
): Promise<ConfirmBatchResult> {
  const parsed = ConfirmBatchSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "اطلاعات تراکنش‌ها برای ثبت معتبر نیست."
    );
  }

  const userObjectId = new Types.ObjectId(userId);
  const { idempotencyKey, transactions } = parsed.data;
  const payloadHash = computePayloadHash(transactions);

  const executeConfirm = async (): Promise<ConfirmBatchResult> =>
    runInTransaction(async (session) => {
      const existingRecord = await IdempotencyModel.findOne({
        userId: userObjectId,
        key: idempotencyKey,
      }).session(session);

      if (existingRecord) {
        if (existingRecord.payloadHash !== payloadHash) {
          throw new ConflictError(
            "این کلید درخواست قبلاً برای تراکنش‌های متفاوتی استفاده شده است."
          );
        }
        const existingTxs = await TransactionModel.find({
          _id: { $in: existingRecord.transactionIds },
          userId: userObjectId,
        })
          .sort({ createdAt: 1 })
          .session(session)
          .lean();

        return {
          batchId: existingRecord.batchId,
          replayed: true,
          transactions: existingTxs.map((t) => toDto(t)),
        };
      }

      await verifyOwnedAccounts(userObjectId, transactions, session);

      const batchId = crypto.randomUUID();
      const createdTxs: TransactionDocument[] = [];

      for (const txInput of transactions) {
        const occurredAt = parseCanonicalDate(txInput.occurredAt);
        if (!occurredAt) {
          throw new ValidationError("تاریخ تراکنش معتبر نیست.");
        }
        const dueDate = txInput.dueDate
          ? parseCanonicalDate(txInput.dueDate)
          : null;

        let relatedDebtObjectId: Types.ObjectId | null = null;
        const txObjectId = new Types.ObjectId();

        // Debt creation (borrowed, lent, debt_created, receivable_created)
        const creationDirection = debtDirectionForCreationType(txInput.type);
        if (creationDirection) {
          const [createdDebt] = await DebtModel.create(
            [
              {
                userId: userObjectId,
                direction: creationDirection,
                counterparty: txInput.counterparty ?? "نامشخص",
                originalAmount: txInput.amount,
                remainingAmount: txInput.amount,
                dueDate,
                status: "open",
                relatedTransactionId: txObjectId,
                notes: txInput.description,
              },
            ],
            { session: session ?? undefined }
          );
          relatedDebtObjectId = createdDebt!._id as Types.ObjectId;
        }

        // Debt or receivable repayment
        if (
          txInput.type === "debt_repayment" ||
          txInput.type === "receivable_repayment"
        ) {
          if (!txInput.relatedDebtId || !Types.ObjectId.isValid(txInput.relatedDebtId)) {
            throw new ValidationError("شناسه بدهی یا طلب مرتبط معتبر نیست.");
          }
          const expectedDirection: DebtDirection =
            txInput.type === "debt_repayment" ? "owed_by_me" : "owed_to_me";

          const debt = await DebtModel.findOne({
            _id: new Types.ObjectId(txInput.relatedDebtId),
            userId: userObjectId,
            direction: expectedDirection,
          }).session(session);

          if (!debt) {
            throw new NotFoundError("بدهی یا طلب مرتبط پیدا نشد.");
          }
          if (txInput.amount > debt.remainingAmount) {
            throw new ValidationError(
              "مبلغ بازپرداخت نمی‌تواند بیشتر از مانده بدهی یا طلب باشد."
            );
          }

          debt.remainingAmount -= txInput.amount;
          debt.status = computeDebtStatus(
            debt.remainingAmount,
            debt.originalAmount
          );
          await debt.save({ session: session ?? undefined });
          relatedDebtObjectId = debt._id as Types.ObjectId;
        }

        const [createdTx] = await TransactionModel.create(
          [
            {
              _id: txObjectId,
              userId: userObjectId,
              type: txInput.type,
              amount: txInput.amount,
              currency: CURRENCY_TOMAN,
              sourceAccountId: txInput.sourceAccountId
                ? new Types.ObjectId(txInput.sourceAccountId)
                : null,
              destinationAccountId: txInput.destinationAccountId
                ? new Types.ObjectId(txInput.destinationAccountId)
                : null,
              category: txInput.category ?? null,
              description: txInput.description,
              counterparty: txInput.counterparty ?? null,
              occurredAt,
              dueDate,
              relatedDebtId: relatedDebtObjectId,
              batchId,
              idempotencyKey,
            },
          ],
          { session: session ?? undefined }
        );
        createdTxs.push(createdTx!);
      }

      await IdempotencyModel.create(
        [
          {
            userId: userObjectId,
            key: idempotencyKey,
            payloadHash,
            batchId,
            transactionIds: createdTxs.map((t) => t._id as Types.ObjectId),
          },
        ],
        { session: session ?? undefined }
      );

      return {
        batchId,
        replayed: false,
        transactions: createdTxs.map((t) => toDto(t)),
      };
    });

  try {
    return await executeConfirm();
  } catch (err) {
    // Handle concurrent duplicate-key race on { userId, key }
    if (isDuplicateKeyError(err)) {
      await connectToDatabase();
      const existingRecord = await IdempotencyModel.findOne({
        userId: userObjectId,
        key: idempotencyKey,
      }).lean();
      if (existingRecord) {
        if (existingRecord.payloadHash !== payloadHash) {
          throw new ConflictError(
            "این کلید درخواست قبلاً برای تراکنش‌های متفاوتی استفاده شده است."
          );
        }
        const existingTxs = await TransactionModel.find({
          _id: { $in: existingRecord.transactionIds },
          userId: userObjectId,
        })
          .sort({ createdAt: 1 })
          .lean();
        return {
          batchId: existingRecord.batchId,
          replayed: true,
          transactions: existingTxs.map((t) => toDto(t)),
        };
      }
    }
    throw err;
  }
}

export interface ListTransactionsFilter {
  type?: ConfirmedTransactionType;
  accountId?: string;
  from?: string;
  to?: string;
  limit?: number;
}

export async function listUserTransactions(
  userId: string,
  filters: ListTransactionsFilter = {}
): Promise<TransactionDto[]> {
  await connectToDatabase();
  const query: Record<string, unknown> = {
    userId: new Types.ObjectId(userId),
  };

  if (filters.type && CONFIRMED_TRANSACTION_TYPES.includes(filters.type)) {
    query.type = filters.type;
  }
  if (filters.accountId && Types.ObjectId.isValid(filters.accountId)) {
    const accId = new Types.ObjectId(filters.accountId);
    query.$or = [{ sourceAccountId: accId }, { destinationAccountId: accId }];
  }
  if (filters.from || filters.to) {
    const occurredRange: Record<string, Date> = {};
    if (filters.from) {
      const d = parseCanonicalDate(filters.from);
      if (d) occurredRange.$gte = d;
    }
    if (filters.to) {
      const d = parseCanonicalDate(filters.to);
      if (d) {
        d.setUTCHours(23, 59, 59, 999);
        occurredRange.$lte = d;
      }
    }
    if (Object.keys(occurredRange).length > 0) {
      query.occurredAt = occurredRange;
    }
  }

  const limit = Math.min(Math.max(filters.limit ?? 100, 1), 200);
  const docs = await TransactionModel.find(query)
    .sort({ occurredAt: -1, createdAt: -1 })
    .limit(limit)
    .lean();

  return docs.map((d) => toDto(d));
}

export const UpdateTransactionSchema = z
  .object({
    amount: z.number().int().positive().max(MAX_TOMAN_AMOUNT).optional(),
    description: z.string().trim().min(1).max(240).optional(),
    category: z.string().trim().max(60).nullable().optional(),
    counterparty: z.string().trim().max(120).nullable().optional(),
    occurredAt: z
      .string()
      .trim()
      .refine((v) => parseCanonicalDate(v) !== null, "تاریخ معتبر نیست.")
      .optional(),
    sourceAccountId: z.string().trim().nullable().optional(),
    destinationAccountId: z.string().trim().nullable().optional(),
  })
  .strict();

export async function updateUserTransaction(
  userId: string,
  transactionId: string,
  rawInput: unknown
): Promise<TransactionDto> {
  if (!Types.ObjectId.isValid(transactionId)) {
    throw new NotFoundError("تراکنش مورد نظر پیدا نشد.");
  }
  const parsed = UpdateTransactionSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "اطلاعات ویرایش تراکنش معتبر نیست."
    );
  }

  const userObjectId = new Types.ObjectId(userId);

  return runInTransaction(async (session) => {
    const tx = await TransactionModel.findOne({
      _id: new Types.ObjectId(transactionId),
      userId: userObjectId,
    }).session(session);

    if (!tx) {
      throw new NotFoundError("تراکنش مورد نظر پیدا نشد.");
    }

    const data = parsed.data;

    // Keep linked debt balances consistent when amount changes
    if (data.amount !== undefined && data.amount !== tx.amount) {
      const delta = data.amount - tx.amount;
      if (
        (tx.type === "debt_repayment" || tx.type === "receivable_repayment") &&
        tx.relatedDebtId
      ) {
        const debt = await DebtModel.findOne({
          _id: tx.relatedDebtId,
          userId: userObjectId,
        }).session(session);
        if (!debt) {
          throw new ConflictError("بدهی مرتبط با این بازپرداخت یافت نشد.");
        }
        const nextRemaining = debt.remainingAmount - delta;
        if (nextRemaining < 0 || nextRemaining > debt.originalAmount) {
          throw new ValidationError(
            "مبلغ جدید بازپرداخت با مانده بدهی همخوانی ندارد."
          );
        }
        debt.remainingAmount = nextRemaining;
        debt.status = computeDebtStatus(debt.remainingAmount, debt.originalAmount);
        await debt.save({ session: session ?? undefined });
      } else if (debtDirectionForCreationType(tx.type) && tx.relatedDebtId) {
        const debt = await DebtModel.findOne({
          _id: tx.relatedDebtId,
          userId: userObjectId,
        }).session(session);
        if (debt) {
          const alreadyRepaid = debt.originalAmount - debt.remainingAmount;
          if (data.amount < alreadyRepaid) {
            throw new ConflictError(
              "مبلغ جدید نمی‌تواند کمتر از مبلغی باشد که تاکنون بازپرداخت شده است."
            );
          }
          debt.originalAmount = data.amount;
          debt.remainingAmount = data.amount - alreadyRepaid;
          debt.status = computeDebtStatus(debt.remainingAmount, debt.originalAmount);
          await debt.save({ session: session ?? undefined });
        }
      }
      tx.amount = data.amount;
    }

    if (data.sourceAccountId !== undefined) {
      if (data.sourceAccountId) {
        if (!Types.ObjectId.isValid(data.sourceAccountId)) {
          throw new ValidationError("شناسه حساب مبدأ معتبر نیست.");
        }
        const acc = await AccountModel.findOne({
          _id: new Types.ObjectId(data.sourceAccountId),
          userId: userObjectId,
          isArchived: false,
        }).session(session);
        if (!acc) throw new AuthorizationError("حساب مبدأ معتبر نیست.");
        tx.sourceAccountId = acc._id as Types.ObjectId;
      } else {
        tx.sourceAccountId = null;
      }
    }

    if (data.destinationAccountId !== undefined) {
      if (data.destinationAccountId) {
        if (!Types.ObjectId.isValid(data.destinationAccountId)) {
          throw new ValidationError("شناسه حساب مقصد معتبر نیست.");
        }
        const acc = await AccountModel.findOne({
          _id: new Types.ObjectId(data.destinationAccountId),
          userId: userObjectId,
          isArchived: false,
        }).session(session);
        if (!acc) throw new AuthorizationError("حساب مقصد معتبر نیست.");
        tx.destinationAccountId = acc._id as Types.ObjectId;
      } else {
        tx.destinationAccountId = null;
      }
    }

    if (
      tx.type === "transfer" &&
      tx.sourceAccountId &&
      tx.destinationAccountId &&
      tx.sourceAccountId.equals(tx.destinationAccountId)
    ) {
      throw new ValidationError("حساب مبدأ و مقصد انتقال نمی‌توانند یکسان باشند.");
    }

    if (data.description !== undefined) tx.description = data.description;
    if (data.category !== undefined) tx.category = data.category;
    if (data.counterparty !== undefined) tx.counterparty = data.counterparty;
    if (data.occurredAt !== undefined) {
      const parsedDate = parseCanonicalDate(data.occurredAt);
      if (!parsedDate) throw new ValidationError("تاریخ معتبر نیست.");
      tx.occurredAt = parsedDate;
    }

    await tx.save({ session: session ?? undefined });
    return toDto(tx);
  });
}

export async function deleteUserTransaction(
  userId: string,
  transactionId: string
): Promise<{ deletedId: string }> {
  if (!Types.ObjectId.isValid(transactionId)) {
    throw new NotFoundError("تراکنش مورد نظر پیدا نشد.");
  }
  const userObjectId = new Types.ObjectId(userId);

  return runInTransaction(async (session) => {
    const tx = await TransactionModel.findOne({
      _id: new Types.ObjectId(transactionId),
      userId: userObjectId,
    }).session(session);

    if (!tx) {
      throw new NotFoundError("تراکنش مورد نظر پیدا نشد.");
    }

    // Preserve debt consistency on deletion
    if (
      (tx.type === "debt_repayment" || tx.type === "receivable_repayment") &&
      tx.relatedDebtId
    ) {
      const debt = await DebtModel.findOne({
        _id: tx.relatedDebtId,
        userId: userObjectId,
      }).session(session);
      if (debt) {
        debt.remainingAmount = Math.min(
          debt.originalAmount,
          debt.remainingAmount + tx.amount
        );
        debt.status = computeDebtStatus(debt.remainingAmount, debt.originalAmount);
        await debt.save({ session: session ?? undefined });
      }
    } else if (debtDirectionForCreationType(tx.type) && tx.relatedDebtId) {
      const debt = await DebtModel.findOne({
        _id: tx.relatedDebtId,
        userId: userObjectId,
      }).session(session);
      if (debt) {
        if (debt.remainingAmount < debt.originalAmount) {
          throw new ConflictError(
            "برای این قرض یا بدهی قبلاً بازپرداخت ثبت شده است؛ ابتدا بازپرداخت‌ها را حذف کنید."
          );
        }
        await DebtModel.deleteOne({ _id: debt._id, userId: userObjectId }).session(
          session
        );
      }
    }

    await TransactionModel.deleteOne({ _id: tx._id, userId: userObjectId }).session(
      session
    );
    return { deletedId: String(tx._id) };
  });
}
