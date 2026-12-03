"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button, Card, Input } from "@/components/ui/primitives";
import {
  formatDateShortFa,
  formatSignedToman,
  toEnglishDigits,
} from "@/lib/persian";
import {
  cn,
  getTransactionBadgeClass,
  getTransactionSign,
  TRANSACTION_TYPE_LABELS,
} from "@/lib/ui";
import type { AccountDto } from "@/modules/accounts/account.service";
import type { DebtDto } from "@/modules/debts/debt.service";
import type { TransactionDto } from "@/modules/transactions/transaction.service";
import { getAccountDirectionRequirements } from "@/modules/transactions/validation";
import {
  CONFIRMED_TRANSACTION_TYPES,
  type ConfirmedTransactionType,
} from "@/types/finance";

export function TransactionsClient({
  initialTransactions,
  accounts,
  debts,
  defaultDate,
  openManualInitially,
}: {
  initialTransactions: TransactionDto[];
  accounts: AccountDto[];
  debts: DebtDto[];
  defaultDate: string;
  openManualInitially: boolean;
}) {
  const router = useRouter();
  const [transactions, setTransactions] =
    useState<TransactionDto[]>(initialTransactions);
  const [typeFilter, setTypeFilter] = useState<string>("");
  const [accountFilter, setAccountFilter] = useState<string>("");
  const [showManualForm, setShowManualForm] = useState(openManualInitially);
  const [editingTxId, setEditingTxId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Manual creation form state
  const [type, setType] = useState<ConfirmedTransactionType>("expense");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [sourceAccountId, setSourceAccountId] = useState(accounts[0]?.id ?? "");
  const [destinationAccountId, setDestinationAccountId] = useState(
    accounts[0]?.id ?? ""
  );
  const [counterparty, setCounterparty] = useState("");
  const [relatedDebtId, setRelatedDebtId] = useState("");
  const [occurredAt, setOccurredAt] = useState(defaultDate);

  // Inline edit state
  const [editAmount, setEditAmount] = useState("");
  const [editDescription, setEditDescription] = useState("");

  const accountMap = new Map(accounts.map((a) => [a.id, a.name]));
  const req = getAccountDirectionRequirements(type);

  const filtered = transactions.filter((tx) => {
    if (typeFilter && tx.type !== typeFilter) return false;
    if (
      accountFilter &&
      tx.sourceAccountId !== accountFilter &&
      tx.destinationAccountId !== accountFilter
    ) {
      return false;
    }
    return true;
  });

  async function handleCreateManual(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const parsedAmount = Number(toEnglishDigits(amount).replace(/[^\d]/g, ""));
    if (!Number.isInteger(parsedAmount) || parsedAmount <= 0) {
      setError("لطفاً مبلغ معتبر به تومان وارد کنید.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idempotencyKey: `manual-${crypto.randomUUID()}`,
          transactions: [
            {
              type,
              amount: parsedAmount,
              sourceAccountId: req.requiresSource
                ? sourceAccountId || null
                : null,
              destinationAccountId: req.requiresDestination
                ? destinationAccountId || null
                : null,
              description,
              counterparty: counterparty.trim() || null,
              occurredAt,
              relatedDebtId:
                type === "debt_repayment" || type === "receivable_repayment"
                  ? relatedDebtId || null
                  : null,
            },
          ],
        }),
      });

      const json = (await res.json()) as {
        ok: boolean;
        data?: { transactions: TransactionDto[] };
        error?: { message: string };
      };

      if (!res.ok || !json.ok || !json.data) {
        setError(json.error?.message ?? "خطا در ثبت تراکنش.");
        return;
      }

      setTransactions((prev) => [...json.data!.transactions, ...prev]);
      setAmount("");
      setDescription("");
      setCounterparty("");
      setShowManualForm(false);
      router.refresh();
    } catch {
      setError("خطا در ارتباط با سرور.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveEdit(txId: string) {
    setError(null);
    const parsedAmount = Number(
      toEnglishDigits(editAmount).replace(/[^\d]/g, "")
    );
    if (!Number.isInteger(parsedAmount) || parsedAmount <= 0) {
      setError("مبلغ واردشده معتبر نیست.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/transactions/${txId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: parsedAmount,
          description: editDescription,
        }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        data?: { transaction: TransactionDto };
        error?: { message: string };
      };
      if (!res.ok || !json.ok || !json.data) {
        setError(json.error?.message ?? "ویرایش انجام نشد.");
        return;
      }
      setTransactions((prev) =>
        prev.map((t) => (t.id === txId ? json.data!.transaction : t))
      );
      setEditingTxId(null);
      router.refresh();
    } catch {
      setError("خطا در ارتباط با سرور.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(txId: string) {
    setError(null);
    try {
      const res = await fetch(`/api/transactions/${txId}`, {
        method: "DELETE",
      });
      const json = (await res.json()) as {
        ok: boolean;
        error?: { message: string };
      };
      if (!res.ok || !json.ok) {
        setError(json.error?.message ?? "حذف تراکنش انجام نشد.");
        return;
      }
      setTransactions((prev) => prev.filter((t) => t.id !== txId));
      router.refresh();
    } catch {
      setError("خطا در ارتباط با سرور.");
    }
  }

  const eligibleDebts = debts.filter((d) => {
    if (d.status === "settled" || d.remainingAmount <= 0) return false;
    if (type === "debt_repayment") return d.direction === "owed_by_me";
    if (type === "receivable_repayment") return d.direction === "owed_to_me";
    return false;
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-stone-900">تراکنش‌ها</h1>
          <p className="text-xs text-stone-500">
            تاریخچه تراکنش‌های تأییدشده و ثبت دستی
          </p>
        </div>
        <Button onClick={() => setShowManualForm((v) => !v)}>
          <Plus className="h-4 w-4" />
          <span>{showManualForm ? "بستن فرم" : "ثبت دستی"}</span>
        </Button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800"
        >
          {error}
        </div>
      )}

      {showManualForm && (
        <Card>
          <h2 className="mb-3 text-sm font-bold text-stone-900">
            ثبت دستی تراکنش
          </h2>
          <form onSubmit={handleCreateManual} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-stone-600">
                نوع
              </label>
              <select
                value={type}
                onChange={(e) =>
                  setType(e.target.value as ConfirmedTransactionType)
                }
                className="min-h-11 w-full rounded-xl border border-stone-200 bg-white px-3 text-sm"
              >
                {CONFIRMED_TRANSACTION_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {TRANSACTION_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-stone-600">
                مبلغ (تومان)
              </label>
              <Input
                dir="ltr"
                inputMode="numeric"
                required
                placeholder="300000"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-stone-600">
                شرح
              </label>
              <Input
                required
                placeholder="مثال: خرید میوه"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-stone-600">
                تاریخ
              </label>
              <Input
                type="date"
                dir="ltr"
                required
                value={occurredAt}
                onChange={(e) => setOccurredAt(e.target.value)}
              />
            </div>

            {req.requiresSource && (
              <div>
                <label className="mb-1 block text-xs font-medium text-stone-600">
                  حساب مبدأ
                </label>
                <select
                  value={sourceAccountId}
                  onChange={(e) => setSourceAccountId(e.target.value)}
                  required
                  className="min-h-11 w-full rounded-xl border border-stone-200 bg-white px-3 text-sm"
                >
                  <option value="">انتخاب کنید...</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {req.requiresDestination && (
              <div>
                <label className="mb-1 block text-xs font-medium text-stone-600">
                  حساب مقصد
                </label>
                <select
                  value={destinationAccountId}
                  onChange={(e) => setDestinationAccountId(e.target.value)}
                  required
                  className="min-h-11 w-full rounded-xl border border-stone-200 bg-white px-3 text-sm"
                >
                  <option value="">انتخاب کنید...</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-stone-600">
                طرف حساب
              </label>
              <Input
                placeholder="نام شخص یا فروشگاه"
                value={counterparty}
                onChange={(e) => setCounterparty(e.target.value)}
              />
            </div>

            {(type === "debt_repayment" ||
              type === "receivable_repayment") && (
              <div>
                <label className="mb-1 block text-xs font-medium text-stone-600">
                  بدهی / طلب مرتبط
                </label>
                <select
                  value={relatedDebtId}
                  onChange={(e) => setRelatedDebtId(e.target.value)}
                  required
                  className="min-h-11 w-full rounded-xl border border-stone-200 bg-white px-3 text-sm"
                >
                  <option value="">انتخاب کنید...</option>
                  {eligibleDebts.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.counterparty} ({d.remainingAmount.toLocaleString("fa-IR")} تومان)
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex justify-end sm:col-span-2">
              <Button type="submit" disabled={saving}>
                {saving ? "در حال ثبت..." : "ثبت تراکنش"}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Filters */}
      <Card className="flex flex-wrap items-center gap-3 p-3">
        <select
          aria-label="فیلتر بر اساس نوع"
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="min-h-10 rounded-xl border border-stone-200 bg-white px-3 text-xs text-stone-700"
        >
          <option value="">همه انواع</option>
          {CONFIRMED_TRANSACTION_TYPES.map((t) => (
            <option key={t} value={t}>
              {TRANSACTION_TYPE_LABELS[t]}
            </option>
          ))}
        </select>

        <select
          aria-label="فیلتر بر اساس حساب"
          value={accountFilter}
          onChange={(e) => setAccountFilter(e.target.value)}
          className="min-h-10 rounded-xl border border-stone-200 bg-white px-3 text-xs text-stone-700"
        >
          <option value="">همه حساب‌ها</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </Card>

      {/* Transaction List */}
      <Card>
        {filtered.length === 0 ? (
          <p className="py-8 text-center text-xs text-stone-500">
            تراکنشی مطابق با فیلتر انتخاب‌شده پیدا نشد.
          </p>
        ) : (
          <div className="divide-y divide-stone-100">
            {filtered.map((tx) => {
              const sign = getTransactionSign(tx.type);
              const src = tx.sourceAccountId
                ? accountMap.get(tx.sourceAccountId)
                : null;
              const dst = tx.destinationAccountId
                ? accountMap.get(tx.destinationAccountId)
                : null;
              const accLabel =
                src && dst ? `${src} ← ${dst}` : src || dst || "بدون حساب";
              const isEditing = editingTxId === tx.id;

              return (
                <div key={tx.id} className="py-3 first:pt-1 last:pb-1">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-stone-900">
                        {tx.description}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-stone-500">
                        <span
                          className={cn(
                            "rounded-md border px-1.5 py-0.5 font-medium",
                            getTransactionBadgeClass(tx.type)
                          )}
                        >
                          {TRANSACTION_TYPE_LABELS[tx.type]}
                        </span>
                        <span>{accLabel}</span>
                        {tx.counterparty && <span>• {tx.counterparty}</span>}
                        <span>• {formatDateShortFa(tx.occurredAt)}</span>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <span
                        className={cn(
                          "tabular-nums-fa text-sm font-bold",
                          sign === "+"
                            ? "text-emerald-700"
                            : sign === "-"
                              ? "text-rose-700"
                              : "text-stone-800"
                        )}
                      >
                        {formatSignedToman(tx.amount, sign)}
                      </span>
                      <button
                        type="button"
                        aria-label="ویرایش تراکنش"
                        onClick={() => {
                          if (isEditing) {
                            setEditingTxId(null);
                          } else {
                            setEditingTxId(tx.id);
                            setEditAmount(String(tx.amount));
                            setEditDescription(tx.description);
                          }
                        }}
                        className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        aria-label="حذف تراکنش"
                        onClick={() => handleDelete(tx.id)}
                        className="rounded-lg p-1.5 text-stone-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {isEditing && (
                    <div className="mt-3 flex flex-wrap items-end gap-2 rounded-xl bg-stone-50 p-3">
                      <div className="min-w-40 flex-1">
                        <label className="mb-1 block text-[11px] text-stone-600">
                          شرح
                        </label>
                        <Input
                          value={editDescription}
                          onChange={(e) => setEditDescription(e.target.value)}
                        />
                      </div>
                      <div className="w-36">
                        <label className="mb-1 block text-[11px] text-stone-600">
                          مبلغ (تومان)
                        </label>
                        <Input
                          dir="ltr"
                          value={editAmount}
                          onChange={(e) => setEditAmount(e.target.value)}
                        />
                      </div>
                      <Button
                        size="sm"
                        disabled={saving}
                        onClick={() => handleSaveEdit(tx.id)}
                      >
                        ذخیره
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
