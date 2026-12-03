import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { TransactionType } from "@/types/finance";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const TRANSACTION_TYPE_LABELS: Record<TransactionType, string> = {
  expense: "هزینه",
  income: "درآمد",
  borrowed: "دریافت قرض",
  lent: "پرداخت قرض",
  debt_repayment: "بازپرداخت بدهی",
  receivable_repayment: "وصول طلب",
  transfer: "انتقال بین حساب",
  debt_created: "ثبت بدهی (بدون وجه)",
  receivable_created: "ثبت طلب (بدون وجه)",
  unknown: "نیاز به بررسی",
};

export function getTransactionSign(type: TransactionType): "+" | "-" | "" {
  switch (type) {
    case "income":
    case "borrowed":
    case "receivable_repayment":
      return "+";
    case "expense":
    case "lent":
    case "debt_repayment":
      return "-";
    default:
      return "";
  }
}

export function getTransactionBadgeClass(type: TransactionType): string {
  switch (type) {
    case "income":
    case "receivable_repayment":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "expense":
      return "bg-rose-50 text-rose-700 border-rose-200";
    case "borrowed":
    case "debt_created":
    case "debt_repayment":
      return "bg-amber-50 text-amber-800 border-amber-200";
    case "lent":
    case "receivable_created":
      return "bg-sky-50 text-sky-700 border-sky-200";
    case "transfer":
      return "bg-stone-100 text-stone-700 border-stone-200";
    case "unknown":
      return "bg-orange-50 text-orange-800 border-orange-200";
  }
}
