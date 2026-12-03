"use client";

import { useState } from "react";
import { AlertTriangle, ChevronDown, ChevronUp, Plus, Trash2 } from "lucide-react";
import { Button, Card, Input } from "@/components/ui/primitives";
import { formatSignedToman, toEnglishDigits } from "@/lib/persian";
import {
  cn,
  getTransactionBadgeClass,
  getTransactionSign,
  TRANSACTION_TYPE_LABELS,
} from "@/lib/ui";
import type { AccountDto } from "@/modules/accounts/account.service";
import type { DebtDto } from "@/modules/debts/debt.service";
import { getAccountDirectionRequirements } from "@/modules/transactions/validation";
import {
  CONFIRMED_TRANSACTION_TYPES,
  type EnrichedTransactionDraft,
  type TransactionType,
} from "@/types/finance";

interface DraftCardProps {
  draft: EnrichedTransactionDraft;
  accounts: AccountDto[];
  debts: DebtDto[];
  defaultDate: string;
  onChange: (updated: EnrichedTransactionDraft) => void;
  onRemove: () => void;
  onQuickCreateAccount: (suggestedName: string) => Promise<AccountDto | null>;
}

export function DraftCard({
  draft,
  accounts,
  debts,
  defaultDate,
  onChange,
  onRemove,
  onQuickCreateAccount,
}: DraftCardProps) {
  const [expanded, setExpanded] = useState(!draft.readyToConfirm);
  const [creatingAccountName, setCreatingAccountName] = useState<string | null>(
    null
  );

  const req = getAccountDirectionRequirements(draft.type);
  const sign = getTransactionSign(draft.type);

  const sourceAccName =
    accounts.find((a) => a.id === draft.sourceAccountId)?.name ??
    draft.sourceAccount;
  const destAccName =
    accounts.find((a) => a.id === draft.destinationAccountId)?.name ??
    draft.destinationAccount;

  let accountSubtitle = "بدون حساب بانکی";
  if (draft.type === "transfer") {
    accountSubtitle = `${sourceAccName ?? "نامشخص"} ← ${destAccName ?? "نامشخص"}`;
  } else if (req.requiresSource) {
    accountSubtitle = sourceAccName ? `از ${sourceAccName}` : "حساب مبدأ نامشخص";
  } else if (req.requiresDestination) {
    accountSubtitle = destAccName ? `به ${destAccName}` : "حساب مقصد نامشخص";
  }

  function recomputeDraft(next: EnrichedTransactionDraft): EnrichedTransactionDraft {
    const nextReq = getAccountDirectionRequirements(next.type);
    const issues: string[] = [];
    if (next.type === "unknown") {
      issues.push("نوع تراکنش را انتخاب کنید.");
    }
    if (!next.amount || !Number.isInteger(next.amount) || next.amount <= 0) {
      issues.push("مبلغ معتبر به تومان وارد کنید.");
    }
    if (!next.description.trim()) {
      issues.push("شرح تراکنش الزامی است.");
    }
    if (nextReq.requiresSource && !next.sourceAccountId) {
      issues.push("حساب مبدأ را انتخاب کنید.");
    }
    if (nextReq.requiresDestination && !next.destinationAccountId) {
      issues.push("حساب مقصد را انتخاب کنید.");
    }
    if (
      next.type === "transfer" &&
      next.sourceAccountId &&
      next.destinationAccountId &&
      next.sourceAccountId === next.destinationAccountId
    ) {
      issues.push("حساب مبدأ و مقصد انتقال نمی‌توانند یکسان باشند.");
    }
    if (
      (next.type === "borrowed" ||
        next.type === "lent" ||
        next.type === "debt_created" ||
        next.type === "receivable_created") &&
      !next.counterparty?.trim()
    ) {
      issues.push("نام طرف حساب را وارد کنید.");
    }
    if (
      (next.type === "debt_repayment" || next.type === "receivable_repayment") &&
      !next.relatedDebtId
    ) {
      issues.push("بدهی یا طلب مرتبط را انتخاب کنید.");
    }

    return {
      ...next,
      validationIssues: issues,
      readyToConfirm: issues.length === 0 && next.type !== "unknown",
    };
  }

  async function handleQuickCreate(
    targetField: "sourceAccountId" | "destinationAccountId",
    suggested: string
  ) {
    setCreatingAccountName(suggested);
    try {
      const created = await onQuickCreateAccount(suggested);
      if (created) {
        onChange(
          recomputeDraft({
            ...draft,
            [targetField]: created.id,
          })
        );
      }
    } finally {
      setCreatingAccountName(null);
    }
  }

  const eligibleDebts = debts.filter((d) => {
    if (d.status === "settled" || d.remainingAmount <= 0) return false;
    if (draft.type === "debt_repayment") return d.direction === "owed_by_me";
    if (draft.type === "receivable_repayment") return d.direction === "owed_to_me";
    return false;
  });

  return (
    <Card
      className={cn(
        "transition-colors",
        !draft.readyToConfirm && "border-amber-300 bg-amber-50/30"
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "inline-flex rounded-lg border px-2 py-0.5 text-[11px] font-medium",
                getTransactionBadgeClass(draft.type)
              )}
            >
              {TRANSACTION_TYPE_LABELS[draft.type]}
            </span>
            <span className="text-xs text-stone-500">{accountSubtitle}</span>
            {draft.counterparty && (
              <span className="text-xs text-stone-500">
                • {draft.counterparty}
              </span>
            )}
          </div>
          <p className="mt-1.5 truncate text-sm font-semibold text-stone-900">
            {draft.description}
          </p>
        </div>

        <div className="shrink-0 text-left">
          <p
            className={cn(
              "tabular-nums-fa text-sm font-bold",
              sign === "+"
                ? "text-emerald-700"
                : sign === "-"
                  ? "text-rose-700"
                  : "text-stone-800"
            )}
          >
            {draft.amount
              ? formatSignedToman(draft.amount, sign)
              : "مبلغ نامشخص"}
          </p>
          <div className="mt-1 flex items-center justify-end gap-1">
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="inline-flex items-center gap-0.5 rounded-lg px-2 py-1 text-xs font-medium text-stone-600 hover:bg-stone-100"
            >
              <span>{expanded ? "بستن" : "ویرایش"}</span>
              {expanded ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
            <button
              type="button"
              aria-label="حذف تراکنش"
              onClick={onRemove}
              className="rounded-lg p-1.5 text-stone-400 hover:bg-rose-50 hover:text-rose-600"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {draft.validationIssues.length > 0 && (
        <div className="mt-2.5 flex items-start gap-2 rounded-xl bg-amber-100/70 px-3 py-2 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <div className="space-y-0.5">
            {draft.validationIssues.map((issue, i) => (
              <p key={i}>{issue}</p>
            ))}
          </div>
        </div>
      )}

      {expanded && (
        <div className="mt-4 space-y-3 border-t border-stone-200/80 pt-3">
          {draft.sourceText && (
            <p className="rounded-xl bg-stone-50 px-3 py-2 text-xs text-stone-600">
              عبارت گفته‌شده: «{draft.sourceText}»
            </p>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-stone-600">
                نوع تراکنش
              </label>
              <select
                value={draft.type}
                onChange={(e) =>
                  onChange(
                    recomputeDraft({
                      ...draft,
                      type: e.target.value as TransactionType,
                    })
                  )
                }
                className="min-h-11 w-full rounded-xl border border-stone-200 bg-white px-3 text-sm text-stone-900 focus:border-teal-600 focus:outline-none"
              >
                {draft.type === "unknown" && (
                  <option value="unknown">انتخاب کنید...</option>
                )}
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
                value={draft.amount !== null ? String(draft.amount) : ""}
                placeholder="مثال: 300000"
                onChange={(e) => {
                  const cleaned = toEnglishDigits(e.target.value).replace(
                    /[^\d]/g,
                    ""
                  );
                  const num = cleaned ? Number(cleaned) : null;
                  onChange(
                    recomputeDraft({
                      ...draft,
                      amount: num && Number.isSafeInteger(num) ? num : null,
                    })
                  );
                }}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-stone-600">
                شرح
              </label>
              <Input
                value={draft.description}
                onChange={(e) =>
                  onChange(
                    recomputeDraft({ ...draft, description: e.target.value })
                  )
                }
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-stone-600">
                تاریخ (میلادی / معادل سرور)
              </label>
              <Input
                type="date"
                dir="ltr"
                value={(draft.occurredAt ?? defaultDate).slice(0, 10)}
                onChange={(e) =>
                  onChange(
                    recomputeDraft({
                      ...draft,
                      occurredAt: e.target.value || defaultDate,
                    })
                  )
                }
              />
            </div>

            {req.requiresSource && (
              <div>
                <label className="mb-1 block text-xs font-medium text-stone-600">
                  حساب مبدأ
                </label>
                <div className="flex gap-2">
                  <select
                    value={draft.sourceAccountId ?? ""}
                    onChange={(e) =>
                      onChange(
                        recomputeDraft({
                          ...draft,
                          sourceAccountId: e.target.value || null,
                        })
                      )
                    }
                    className="min-h-11 flex-1 rounded-xl border border-stone-200 bg-white px-3 text-sm text-stone-900 focus:border-teal-600 focus:outline-none"
                  >
                    <option value="">انتخاب حساب...</option>
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name}
                      </option>
                    ))}
                  </select>
                  {!draft.sourceAccountId && draft.sourceAccount && (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={creatingAccountName === draft.sourceAccount}
                      onClick={() =>
                        handleQuickCreate("sourceAccountId", draft.sourceAccount!)
                      }
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>ساخت «{draft.sourceAccount}»</span>
                    </Button>
                  )}
                </div>
              </div>
            )}

            {req.requiresDestination && (
              <div>
                <label className="mb-1 block text-xs font-medium text-stone-600">
                  حساب مقصد
                </label>
                <div className="flex gap-2">
                  <select
                    value={draft.destinationAccountId ?? ""}
                    onChange={(e) =>
                      onChange(
                        recomputeDraft({
                          ...draft,
                          destinationAccountId: e.target.value || null,
                        })
                      )
                    }
                    className="min-h-11 flex-1 rounded-xl border border-stone-200 bg-white px-3 text-sm text-stone-900 focus:border-teal-600 focus:outline-none"
                  >
                    <option value="">انتخاب حساب...</option>
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name}
                      </option>
                    ))}
                  </select>
                  {!draft.destinationAccountId && draft.destinationAccount && (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={creatingAccountName === draft.destinationAccount}
                      onClick={() =>
                        handleQuickCreate(
                          "destinationAccountId",
                          draft.destinationAccount!
                        )
                      }
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>ساخت «{draft.destinationAccount}»</span>
                    </Button>
                  )}
                </div>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-stone-600">
                طرف حساب (اختیاری / الزامی برای قرض)
              </label>
              <Input
                value={draft.counterparty ?? ""}
                placeholder="مثال: علی"
                onChange={(e) =>
                  onChange(
                    recomputeDraft({
                      ...draft,
                      counterparty: e.target.value.trim() || null,
                    })
                  )
                }
              />
            </div>

            {(draft.type === "debt_repayment" ||
              draft.type === "receivable_repayment") && (
              <div>
                <label className="mb-1 block text-xs font-medium text-stone-600">
                  بدهی / طلب مرتبط
                </label>
                <select
                  value={draft.relatedDebtId ?? ""}
                  onChange={(e) =>
                    onChange(
                      recomputeDraft({
                        ...draft,
                        relatedDebtId: e.target.value || null,
                      })
                    )
                  }
                  className="min-h-11 w-full rounded-xl border border-stone-200 bg-white px-3 text-sm text-stone-900 focus:border-teal-600 focus:outline-none"
                >
                  <option value="">انتخاب کنید...</option>
                  {eligibleDebts.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.counterparty} (مانده:{" "}
                      {d.remainingAmount.toLocaleString("fa-IR")} تومان)
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}
