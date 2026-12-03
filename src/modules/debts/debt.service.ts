import { Types } from "mongoose";
import { z } from "zod";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { connectToDatabase } from "@/lib/mongodb";
import { parseCanonicalDate } from "@/lib/persian";
import { DebtModel } from "@/modules/debts/debt.model";
import { MAX_TOMAN_AMOUNT } from "@/modules/transactions/validation";
import {
  DEBT_DIRECTIONS,
  type DebtContextItem,
  type DebtDirection,
  type DebtStatus,
} from "@/types/finance";

export const CreateDebtSchema = z
  .object({
    direction: z.enum(DEBT_DIRECTIONS),
    counterparty: z.string().trim().min(1, "نام طرف حساب الزامی است.").max(120),
    originalAmount: z.number().int().positive().max(MAX_TOMAN_AMOUNT),
    dueDate: z
      .string()
      .trim()
      .refine((v) => parseCanonicalDate(v) !== null, "سررسید معتبر نیست.")
      .nullable()
      .optional()
      .default(null),
    notes: z.string().trim().max(300).nullable().optional().default(null),
  })
  .strict();

export const UpdateDebtSchema = z
  .object({
    counterparty: z.string().trim().min(1).max(120).optional(),
    dueDate: z
      .string()
      .trim()
      .refine((v) => parseCanonicalDate(v) !== null, "سررسید معتبر نیست.")
      .nullable()
      .optional(),
    notes: z.string().trim().max(300).nullable().optional(),
  })
  .strict();

export interface DebtDto {
  id: string;
  direction: DebtDirection;
  counterparty: string;
  originalAmount: number;
  remainingAmount: number;
  dueDate: string | null;
  status: DebtStatus;
  relatedTransactionId: string | null;
  notes: string | null;
  createdAt: string;
}

function toDto(doc: {
  _id: Types.ObjectId;
  direction: DebtDirection;
  counterparty: string;
  originalAmount: number;
  remainingAmount: number;
  dueDate: Date | null;
  status: DebtStatus;
  relatedTransactionId: Types.ObjectId | null;
  notes: string | null;
  createdAt: Date;
}): DebtDto {
  return {
    id: String(doc._id),
    direction: doc.direction,
    counterparty: doc.counterparty,
    originalAmount: doc.originalAmount,
    remainingAmount: doc.remainingAmount,
    dueDate: doc.dueDate ? doc.dueDate.toISOString() : null,
    status: doc.status,
    relatedTransactionId: doc.relatedTransactionId
      ? String(doc.relatedTransactionId)
      : null,
    notes: doc.notes ?? null,
    createdAt: doc.createdAt.toISOString(),
  };
}

export async function listUserDebts(
  userId: string,
  options: { direction?: DebtDirection; status?: DebtStatus } = {}
): Promise<DebtDto[]> {
  await connectToDatabase();
  const filter: Record<string, unknown> = {
    userId: new Types.ObjectId(userId),
  };
  if (options.direction) filter.direction = options.direction;
  if (options.status) filter.status = options.status;

  const docs = await DebtModel.find(filter)
    .sort({ status: 1, dueDate: 1, createdAt: -1 })
    .lean();
  return docs.map((d) => toDto(d));
}

export async function getOpenDebtContext(
  userId: string
): Promise<DebtContextItem[]> {
  await connectToDatabase();
  const docs = await DebtModel.find({
    userId: new Types.ObjectId(userId),
    status: { $in: ["open", "partial"] },
    remainingAmount: { $gt: 0 },
  })
    .sort({ dueDate: 1, createdAt: -1 })
    .lean();

  return docs.map((d) => ({
    id: String(d._id),
    direction: d.direction,
    counterparty: d.counterparty,
    originalAmount: d.originalAmount,
    remainingAmount: d.remainingAmount,
    dueDate: d.dueDate ? d.dueDate.toISOString().slice(0, 10) : null,
  }));
}

export async function createManualDebt(
  userId: string,
  rawInput: unknown
): Promise<DebtDto> {
  const parsed = CreateDebtSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "اطلاعات بدهی/طلب معتبر نیست."
    );
  }

  await connectToDatabase();
  const dueDate = parsed.data.dueDate
    ? parseCanonicalDate(parsed.data.dueDate)
    : null;

  const doc = await DebtModel.create({
    userId: new Types.ObjectId(userId),
    direction: parsed.data.direction,
    counterparty: parsed.data.counterparty,
    originalAmount: parsed.data.originalAmount,
    remainingAmount: parsed.data.originalAmount,
    dueDate,
    status: "open",
    notes: parsed.data.notes ?? null,
  });

  return toDto(doc);
}

export async function updateUserDebt(
  userId: string,
  debtId: string,
  rawInput: unknown
): Promise<DebtDto> {
  if (!Types.ObjectId.isValid(debtId)) {
    throw new NotFoundError("بدهی یا طلب مورد نظر پیدا نشد.");
  }
  const parsed = UpdateDebtSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "اطلاعات ویرایش معتبر نیست."
    );
  }

  await connectToDatabase();
  const debt = await DebtModel.findOne({
    _id: new Types.ObjectId(debtId),
    userId: new Types.ObjectId(userId),
  });
  if (!debt) {
    throw new NotFoundError("بدهی یا طلب مورد نظر پیدا نشد.");
  }

  if (parsed.data.counterparty !== undefined) {
    debt.counterparty = parsed.data.counterparty;
  }
  if (parsed.data.dueDate !== undefined) {
    debt.dueDate = parsed.data.dueDate
      ? parseCanonicalDate(parsed.data.dueDate)
      : null;
  }
  if (parsed.data.notes !== undefined) {
    debt.notes = parsed.data.notes;
  }

  await debt.save();
  return toDto(debt);
}

export async function getUpcomingDueDebts(
  userId: string,
  daysAhead = 7
): Promise<DebtDto[]> {
  await connectToDatabase();
  const now = new Date();
  const horizon = new Date(now.getTime() + daysAhead * 24 * 60 * 60 * 1000);

  const docs = await DebtModel.find({
    userId: new Types.ObjectId(userId),
    status: { $in: ["open", "partial"] },
    remainingAmount: { $gt: 0 },
    dueDate: { $ne: null, $lte: horizon },
  })
    .sort({ dueDate: 1 })
    .lean();

  return docs.map((d) => toDto(d));
}
