import { Types } from "mongoose";
import { z } from "zod";
import {
  AuthenticationError,
  ConflictError,
  NotFoundError,
  ValidationError,
} from "@/lib/errors";
import { connectToDatabase } from "@/lib/mongodb";
import { hashPassword, verifyPassword } from "@/modules/auth/password";
import type { SessionUser } from "@/modules/auth/session";
import { UserModel } from "@/modules/auth/user.model";

export const RegisterSchema = z
  .object({
    name: z.string().trim().min(2, "نام باید حداقل ۲ حرف باشد.").max(100),
    email: z.string().trim().email("ایمیل معتبر نیست.").max(160),
    password: z
      .string()
      .min(8, "رمز عبور باید حداقل ۸ کاراکتر باشد.")
      .max(128),
  })
  .strict();

export const LoginSchema = z
  .object({
    email: z.string().trim().email("ایمیل معتبر نیست.").max(160),
    password: z.string().min(1, "رمز عبور الزامی است.").max(128),
  })
  .strict();

export const UpdateProfileSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    phone: z
      .string()
      .trim()
      .regex(/^(?:\+98|0)?9\d{9}$/, "شماره موبایل معتبر نیست (مثال: 09123456789).")
      .nullable()
      .optional(),
    accountantPhone: z
      .string()
      .trim()
      .regex(/^(?:\+98|0)?9\d{9}$/, "شماره موبایل حسابدار معتبر نیست.")
      .nullable()
      .optional(),
    weeklyReportEnabled: z.boolean().optional(),
    weeklyReportRecipient: z.enum(["self", "accountant", "both"]).optional(),
  })
  .strict();

export interface UserProfileDto {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  accountantPhone: string | null;
  weeklyReportEnabled: boolean;
  weeklyReportRecipient: "self" | "accountant" | "both";
}

export async function registerUser(rawInput: unknown): Promise<SessionUser> {
  const parsed = RegisterSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "اطلاعات ثبت‌نام معتبر نیست."
    );
  }

  await connectToDatabase();
  const normalizedEmail = parsed.data.email.toLowerCase();

  const existing = await UserModel.findOne({ email: normalizedEmail }).lean();
  if (existing) {
    throw new ConflictError("حسابی با این ایمیل قبلاً ثبت شده است.");
  }

  const passwordHash = await hashPassword(parsed.data.password);
  const created = await UserModel.create({
    name: parsed.data.name,
    email: normalizedEmail,
    passwordHash,
  });

  return {
    userId: String(created._id),
    email: created.email,
    name: created.name,
  };
}

export async function loginUser(rawInput: unknown): Promise<SessionUser> {
  const parsed = LoginSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "ایمیل یا رمز عبور معتبر نیست."
    );
  }

  await connectToDatabase();
  const normalizedEmail = parsed.data.email.toLowerCase();
  const user = await UserModel.findOne({ email: normalizedEmail }).lean();

  if (!user) {
    throw new AuthenticationError("ایمیل یا رمز عبور اشتباه است.");
  }

  const valid = await verifyPassword(parsed.data.password, user.passwordHash);
  if (!valid) {
    throw new AuthenticationError("ایمیل یا رمز عبور اشتباه است.");
  }

  return {
    userId: String(user._id),
    email: user.email,
    name: user.name,
  };
}

export async function getUserProfile(userId: string): Promise<UserProfileDto> {
  await connectToDatabase();
  const user = await UserModel.findById(new Types.ObjectId(userId)).lean();
  if (!user) {
    throw new NotFoundError("کاربر پیدا نشد.");
  }
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    phone: user.phone ?? null,
    accountantPhone: user.accountantPhone ?? null,
    weeklyReportEnabled: user.weeklyReportEnabled,
    weeklyReportRecipient: user.weeklyReportRecipient,
  };
}

export async function updateUserProfile(
  userId: string,
  rawInput: unknown
): Promise<UserProfileDto> {
  const parsed = UpdateProfileSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "تنظیمات واردشده معتبر نیست."
    );
  }

  await connectToDatabase();
  const user = await UserModel.findById(new Types.ObjectId(userId));
  if (!user) {
    throw new NotFoundError("کاربر پیدا نشد.");
  }

  if (parsed.data.name !== undefined) user.name = parsed.data.name;
  if (parsed.data.phone !== undefined) user.phone = parsed.data.phone;
  if (parsed.data.accountantPhone !== undefined) {
    user.accountantPhone = parsed.data.accountantPhone;
  }
  if (parsed.data.weeklyReportEnabled !== undefined) {
    user.weeklyReportEnabled = parsed.data.weeklyReportEnabled;
  }
  if (parsed.data.weeklyReportRecipient !== undefined) {
    user.weeklyReportRecipient = parsed.data.weeklyReportRecipient;
  }

  await user.save();
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    phone: user.phone ?? null,
    accountantPhone: user.accountantPhone ?? null,
    weeklyReportEnabled: user.weeklyReportEnabled,
    weeklyReportRecipient: user.weeklyReportRecipient,
  };
}
