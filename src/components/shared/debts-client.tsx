"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Plus } from "lucide-react";
import { Button, Card, Input } from "@/components/ui/primitives";
import {
  formatDateShortFa,
  formatToman,
  toEnglishDigits,
} from "@/lib/persian";
import { cn } from "@/lib/ui";
import type { AccountDto } from "@/modules/accounts/account.service";
import type { DebtDto } from "@/modules/debts/debt.service";
import type { DebtDirection } from "@/types/finance";

const STATUS_LABELS = {
  open: "باز",
  partial: "تسویه جزئی",
  settled: "تسویه‌شده",
} as const;

export function DebtsClient({
  initialDebts,
  accounts,
  defaultDate,
}: {
  initialDebts: DebtDto[];
  accounts: AccountDto[];
  defaultDate: string;
}) {
  const router = useRouter();
  const [debts, setDebts] = useState<DebtDto[]>(initialDebts);
  const [tab, setTab] = useState<DebtDirection>("owed_by_me");
  const [showCreate, setShowCreate] = useState(false);
  const [repayingDebtId, setRepayingDebtId] = useState<string | null>(null);
  const [repayAmount, setRepayAmount] = useState("");
  const [repayAccountId, setRepayAccountId] = useState(accounts[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Create manual debt state
  const [counterparty, setCounterparty] = useState("");
  const [originalAmount, setOriginalAmount] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");

  const visibleDebts = debts.filter((d) => d.direction === tab);

  async function handleCreateDebt(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const parsedAmount = Number(
      toEnglishDigits(originalAmount).replace(/[^\d]/g, "")
    );
    if (!Number.isInteger(parsedAmount) || parsedAmount <= 0) {
      setError("مبلغ بدهی یا طلب را به صورت عدد صحیح وارد کنید.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/debts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          direction: tab,
          counterparty,
          originalAmount: parsedAmount,
          dueDate: dueDate || null,
          notes: notes.trim() || null,
        }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        data?: { debt: DebtDto };
        error?: { message: string };
      };
      if (!res.ok || !json.ok || !json.data) {
        setError(json.error?.message ?? "ثبت انجام نشد.");
        return;
      }
      setDebts((prev) => [json.data!.debt, ...prev]);
      setCounterparty("");
      setOriginalAmount("");
      setDueDate("");
      setNotes("");
      setShowCreate(false);
      router.refresh();
    } catch {
      setError("خطا در ارتباط با سرور.");
    } finally {
      setSaving(false);
    }
  }

  async function handleRepay(debt: DebtDto) {
    setError(null);
    const parsedAmount = Number(
      toEnglishDigits(repayAmount).replace(/[^\d]/g, "")
    );
    if (!Number.isInteger(parsedAmount) || parsedAmount <= 0) {
      setError("مبلغ بازپرداخت معتبر نیست.");
      return;
    }
    if (!repayAccountId) {
      setError("لطفاً حساب بانکی یا نقدی را انتخاب کنید.");
      return;
    }

    setSaving(true);
    try {
      const isMyDebt = debt.direction === "owed_by_me";
      const res = await fetch("/api/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idempotencyKey: `repay-${debt.id}-${crypto.randomUUID()}`,
          transactions: [
            {
              type: isMyDebt ? "debt_repayment" : "receivable_repayment",
              amount: parsedAmount,
              sourceAccountId: isMyDebt ? repayAccountId : null,
              destinationAccountId: isMyDebt ? null : repayAccountId,
              relatedDebtId: debt.id,
              counterparty: debt.counterparty,
              description: isMyDebt
                ? `بازپرداخت بدهی به ${debt.counterparty}`
                : `دریافت طلب از ${debt.counterparty}`,
              occurredAt: defaultDate,
            },
          ],
        }),
      });

      const json = (await res.json()) as {
        ok: boolean;
        error?: { message: string };
      };
      if (!res.ok || !json.ok) {
        setError(json.error?.message ?? "ثبت بازپرداخت انجام نشد.");
        return;
      }

      const nextRemaining = Math.max(0, debt.remainingAmount - parsedAmount);
      setDebts((prev) =>
        prev.map((d) =>
          d.id === debt.id
            ? {
                ...d,
                remainingAmount: nextRemaining,
                status:
                  nextRemaining === 0
                    ? "settled"
                    : nextRemaining < d.originalAmount
                      ? "partial"
                      : "open",
              }
            : d
        )
      );
      setRepayingDebtId(null);
      setRepayAmount("");
      router.refresh();
    } catch {
      setError("خطا در ارتباط با سرور.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-stone-900">بدهی‌ها و طلب‌ها</h1>
          <p className="text-xs text-stone-500">
            پیگیری قرض‌های دریافتی، پرداختی و بازپرداخت‌های جزئی یا کامل
          </p>
        </div>
        <Button onClick={() => setShowCreate((v) => !v)}>
          <Plus className="h-4 w-4" />
          <span>{tab === "owed_by_me" ? "ثبت بدهی جدید" : "ثبت طلب جدید"}</span>
        </Button>
      </div>

      {/* Direction Tabs */}
      <div className="grid grid-cols-2 gap-2 rounded-2xl border border-stone-200 bg-white p-1.5">
        <button
          type="button"
          onClick={() => setTab("owed_by_me")}
          className={cn(
            "min-h-10 rounded-xl text-xs font-bold transition-colors",
            tab === "owed_by_me"
              ? "bg-teal-700 text-white"
              : "text-stone-600 hover:bg-stone-50"
          )}
        >
          بدهی‌های من
        </button>
        <button
          type="button"
          onClick={() => setTab("owed_to_me")}
          className={cn(
            "min-h-10 rounded-xl text-xs font-bold transition-colors",
            tab === "owed_to_me"
              ? "bg-teal-700 text-white"
              : "text-stone-600 hover:bg-stone-50"
          )}
        >
          طلب‌های من
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800"
        >
          {error}
        </div>
      )}

      {showCreate && (
        <Card>
          <h2 className="mb-3 text-sm font-bold text-stone-900">
            {tab === "owed_by_me" ? "ثبت بدهی جدید" : "ثبت طلب جدید"}
          </h2>
          <form onSubmit={handleCreateDebt} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-stone-600">
                نام طرف حساب
              </label>
              <Input
                required
                placeholder="مثال: علی"
                value={counterparty}
                onChange={(e) => setCounterparty(e.target.value)}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-stone-600">
                مبلغ (تومان)
              </label>
              <Input
                dir="ltr"
                inputMode="numeric"
                required
                placeholder="2000000"
                value={originalAmount}
                onChange={(e) => setOriginalAmount(e.target.value)}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-stone-600">
                سررسید (اختیاری)
              </label>
              <Input
                type="date"
                dir="ltr"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-stone-600">
                توضیحات
              </label>
              <Input
                placeholder="توضیح کوتاه"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
            <div className="flex justify-end sm:col-span-2">
              <Button type="submit" disabled={saving}>
                ذخیره
              </Button>
            </div>
          </form>
        </Card>
      )}

      <div className="space-y-3">
        {visibleDebts.length === 0 ? (
          <Card>
            <p className="py-6 text-center text-xs text-stone-500">
              {tab === "owed_by_me"
                ? "بدهی ثبت‌شده‌ای وجود ندارد."
                : "طلب ثبت‌شده‌ای وجود ندارد."}
            </p>
          </Card>
        ) : (
          visibleDebts.map((debt) => {
            const isRepaying = repayingDebtId === debt.id;

            return (
              <Card key={debt.id}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-bold text-stone-900">
                        {debt.counterparty}
                      </p>
                      <span
                        className={cn(
                          "rounded-md px-2 py-0.5 text-[11px] font-medium",
                          debt.status === "settled"
                            ? "bg-emerald-50 text-emerald-700"
                            : debt.status === "partial"
                              ? "bg-amber-50 text-amber-800"
                              : "bg-stone-100 text-stone-700"
                        )}
                      >
                        {STATUS_LABELS[debt.status]}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-stone-500">
                      مبلغ کل: {formatToman(debt.originalAmount)}
                      {debt.dueDate && ` • سررسید: ${formatDateShortFa(debt.dueDate)}`}
                    </p>
                    {debt.notes && (
                      <p className="mt-0.5 text-xs text-stone-500">
                        {debt.notes}
                      </p>
                    )}
                  </div>

                  <div className="text-left">
                    <p className="tabular-nums-fa text-sm font-bold text-stone-900">
                      مانده: {formatToman(debt.remainingAmount)}
                    </p>
                    {debt.status !== "settled" ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        className="mt-2"
                        onClick={() => {
                          if (isRepaying) {
                            setRepayingDebtId(null);
                          } else {
                            setRepayingDebtId(debt.id);
                            setRepayAmount(String(debt.remainingAmount));
                          }
                        }}
                      >
                        {debt.direction === "owed_by_me"
                          ? "ثبت پرداخت"
                          : "ثبت دریافت"}
                      </Button>
                    ) : (
                      <span className="mt-1 inline-flex items-center gap-1 text-xs text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>تسویه کامل</span>
                      </span>
                    )}
                  </div>
                </div>

                {isRepaying && (
                  <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-stone-100 pt-3">
                    <div className="w-40">
                      <label className="mb-1 block text-[11px] text-stone-600">
                        مبلغ (تومان)
                      </label>
                      <Input
                        dir="ltr"
                        inputMode="numeric"
                        value={repayAmount}
                        onChange={(e) => setRepayAmount(e.target.value)}
                      />
                    </div>
                    <div className="min-w-40 flex-1">
                      <label className="mb-1 block text-[11px] text-stone-600">
                        {debt.direction === "owed_by_me"
                          ? "از حساب"
                          : "به حساب"}
                      </label>
                      <select
                        value={repayAccountId}
                        onChange={(e) => setRepayAccountId(e.target.value)}
                        className="min-h-11 w-full rounded-xl border border-stone-200 bg-white px-3 text-sm"
                      >
                        <option value="">انتخاب حساب...</option>
                        {accounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <Button
                      size="sm"
                      disabled={saving}
                      onClick={() => handleRepay(debt)}
                    >
                      تأیید و ثبت
                    </Button>
                  </div>
                )}
              </Card>
            );
          })
        )}
      </div>
    </div>
  );
}
