import { Types } from "mongoose";
import { z } from "zod";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { connectToDatabase } from "@/lib/mongodb";
import { normalizePersianAccountText } from "@/modules/accounts/account-matching";
import { AccountModel } from "@/modules/accounts/account.model";
import { ACCOUNT_TYPES, type AccountContextItem, type AccountType } from "@/types/finance";

export const CreateAccountSchema = z
  .object({
    name: z.string().trim().min(1, "نام حساب الزامی است.").max(80),
    aliases: z.array(z.string().trim().min(1).max(60)).max(15).optional().default([]),
    type: z.enum(ACCOUNT_TYPES).optional().default("bank"),
    openingBalance: z.number().int().nullable().optional().default(null),
  })
  .strict();

export const UpdateAccountSchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    aliases: z.array(z.string().trim().min(1).max(60)).max(15).optional(),
    type: z.enum(ACCOUNT_TYPES).optional(),
    openingBalance: z.number().int().nullable().optional(),
    isArchived: z.boolean().optional(),
  })
  .strict();

export interface AccountDto {
  id: string;
  name: string;
  normalizedName: string;
  aliases: string[];
  type: AccountType;
  openingBalance: number | null;
  isArchived: boolean;
}

function toDto(doc: {
  _id: Types.ObjectId;
  name: string;
  normalizedName: string;
  aliases: string[];
  type: AccountType;
  openingBalance: number | null;
  isArchived: boolean;
}): AccountDto {
  return {
    id: String(doc._id),
    name: doc.name,
    normalizedName: doc.normalizedName,
    aliases: doc.aliases ?? [],
    type: doc.type,
    openingBalance: doc.openingBalance ?? null,
    isArchived: doc.isArchived,
  };
}

export async function listUserAccounts(
  userId: string,
  options: { includeArchived?: boolean } = {}
): Promise<AccountDto[]> {
  await connectToDatabase();
  const filter: Record<string, unknown> = {
    userId: new Types.ObjectId(userId),
  };
  if (!options.includeArchived) {
    filter.isArchived = false;
  }
  const docs = await AccountModel.find(filter).sort({ createdAt: 1 }).lean();
  return docs.map((d) => toDto(d));
}

export async function getAccountContext(
  userId: string
): Promise<AccountContextItem[]> {
  const accounts = await listUserAccounts(userId, { includeArchived: false });
  return accounts.map((a) => ({
    id: a.id,
    name: a.name,
    normalizedName: a.normalizedName,
    aliases: a.aliases,
    type: a.type,
  }));
}

export async function createUserAccount(
  userId: string,
  rawInput: unknown
): Promise<AccountDto> {
  const parsed = CreateAccountSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "اطلاعات حساب معتبر نیست."
    );
  }

  await connectToDatabase();
  const normalizedName = normalizePersianAccountText(parsed.data.name);
  if (!normalizedName) {
    throw new ValidationError("نام حساب معتبر نیست.");
  }

  const existing = await AccountModel.findOne({
    userId: new Types.ObjectId(userId),
    normalizedName,
  }).lean();

  if (existing) {
    throw new ConflictError("حسابی با این نام از قبل وجود دارد.");
  }

  const doc = await AccountModel.create({
    userId: new Types.ObjectId(userId),
    name: parsed.data.name,
    normalizedName,
    aliases: [...new Set(parsed.data.aliases.map((a) => a.trim()).filter(Boolean))],
    type: parsed.data.type,
    openingBalance: parsed.data.openingBalance ?? null,
    isArchived: false,
  });

  return toDto(doc);
}

export async function updateUserAccount(
  userId: string,
  accountId: string,
  rawInput: unknown
): Promise<AccountDto> {
  if (!Types.ObjectId.isValid(accountId)) {
    throw new NotFoundError("حساب مورد نظر پیدا نشد.");
  }
  const parsed = UpdateAccountSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "اطلاعات ویرایش حساب معتبر نیست."
    );
  }

  await connectToDatabase();
  const account = await AccountModel.findOne({
    _id: new Types.ObjectId(accountId),
    userId: new Types.ObjectId(userId),
  });

  if (!account) {
    throw new NotFoundError("حساب مورد نظر پیدا نشد.");
  }

  if (parsed.data.name !== undefined) {
    const nextNormalized = normalizePersianAccountText(parsed.data.name);
    if (!nextNormalized) {
      throw new ValidationError("نام حساب معتبر نیست.");
    }
    if (nextNormalized !== account.normalizedName) {
      const collision = await AccountModel.findOne({
        userId: new Types.ObjectId(userId),
        normalizedName: nextNormalized,
        _id: { $ne: account._id },
      }).lean();
      if (collision) {
        throw new ConflictError("حساب دیگری با این نام وجود دارد.");
      }
      account.normalizedName = nextNormalized;
    }
    account.name = parsed.data.name;
  }

  if (parsed.data.aliases !== undefined) {
    account.aliases = [...new Set(parsed.data.aliases.map((a) => a.trim()).filter(Boolean))];
  }
  if (parsed.data.type !== undefined) {
    account.type = parsed.data.type;
  }
  if (parsed.data.openingBalance !== undefined) {
    account.openingBalance = parsed.data.openingBalance;
  }
  if (parsed.data.isArchived !== undefined) {
    account.isArchived = parsed.data.isArchived;
  }

  await account.save();
  return toDto(account);
}
