"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Archive, Plus, Wallet } from "lucide-react";
import { Button, Card, Input } from "@/components/ui/primitives";
import { formatSignedToman, formatToman, toEnglishDigits } from "@/lib/persian";
import type { AccountDto } from "@/modules/accounts/account.service";
import type { AccountBalanceSummary } from "@/modules/reports/summary.service";
import { ACCOUNT_TYPES, type AccountType } from "@/types/finance";

const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  bank: "حساب بانکی",
  card: "کارت بانکی",
  cash: "نقدی / کیف پول",
  wallet: "کیف پول دیجیتال",
  other: "سایر",
};

const QUICK_PRESETS: Array<{ name: string; aliases: string[]; type: AccountType }> = [
  { name: "مهر", aliases: ["بانک مهر", "مهر ایران", "کارت مهر"], type: "bank" },
  { name: "پاسارگاد", aliases: ["بانک پاسارگاد", "کارت پاسارگاد"], type: "bank" },
  { name: "ملت", aliases: ["بانک ملت", "کارت ملت"], type: "bank" },
  { name: "بلو", aliases: ["بلوبانک", "بلو بانک"], type: "bank" },
  { name: "نقدی", aliases: ["نقد", "کیف پول"], type: "cash" },
];

export function AccountsClient({
  initialAccounts,
  balances,
}: {
  initialAccounts: AccountDto[];
  balances: AccountBalanceSummary[];
}) {
  const router = useRouter();
  const [accounts, setAccounts] = useState<AccountDto[]>(initialAccounts);
  const [name, setName] = useState("");
  const [aliasesText, setAliasesText] = useState("");
  const [type, setType] = useState<AccountType>("bank");
  const [openingBalance, setOpeningBalance] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const balanceMap = new Map(balances.map((b) => [b.accountId, b]));

  async function createAccount(payload: {
    name: string;
    aliases: string[];
    type: AccountType;
    openingBalance: number | null;
  }) {
    setError(null);
    setSaving(true);
    try {
      const res = await fetch("/api/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        ok: boolean;
        data?: { account: AccountDto };
        error?: { message: string };
      };
      if (!res.ok || !json.ok || !json.data) {
        setError(json.error?.message ?? "خطا در افزودن حساب.");
        return;
      }
      setAccounts((prev) => [...prev, json.data!.account]);
      setName("");
      setAliasesText("");
      setOpeningBalance("");
      router.refresh();
    } catch {
      setError("خطا در ارتباط با سرور.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanedBalance = toEnglishDigits(openingBalance).replace(/[^\d-]/g, "");
    const parsedBalance = cleanedBalance ? Number(cleanedBalance) : null;
    if (
      parsedBalance !== null &&
      !Number.isSafeInteger(parsedBalance)
    ) {
      setError("موجودی اولیه باید عدد صحیح به تومان باشد.");
      return;
    }

    const aliases = aliasesText
      .split(/[،,]/)
      .map((s) => s.trim())
      .filter(Boolean);

    await createAccount({
      name,
      aliases,
      type,
      openingBalance: parsedBalance,
    });
  }

  async function handleArchive(accountId: string) {
    setError(null);
    try {
      const res = await fetch(`/api/accounts/${accountId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isArchived: true }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        error?: { message: string };
      };
      if (!res.ok || !json.ok) {
        setError(json.error?.message ?? "بایگانی حساب انجام نشد.");
        return;
      }
      setAccounts((prev) => prev.filter((a) => a.id !== accountId));
      router.refresh();
    } catch {
      setError("خطا در ارتباط با سرور.");
    }
  }

  const existingNames = new Set(accounts.map((a) => a.name));

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-bold text-stone-900">حساب‌ها</h1>
        <p className="text-xs text-stone-500">
          حساب‌های بانکی و نقدی شما بدون نیاز به اطلاعات کارت یا رمز بانکی
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800"
        >
          {error}
        </div>
      )}

      {/* Quick Presets */}
      <Card>
        <p className="mb-2.5 text-xs font-semibold text-stone-700">
          افزودن سریع حساب‌های رایج:
        </p>
        <div className="flex flex-wrap gap-2">
          {QUICK_PRESETS.map((preset) => {
            const exists = existingNames.has(preset.name);
            return (
              <Button
                key={preset.name}
                size="sm"
                variant="secondary"
                disabled={exists || saving}
                onClick={() =>
                  createAccount({
                    name: preset.name,
                    aliases: preset.aliases,
                    type: preset.type,
                    openingBalance: null,
                  })
                }
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{exists ? `${preset.name} (ثبت‌شده)` : preset.name}</span>
              </Button>
            );
          })}
        </div>
      </Card>

      {/* Create Custom Account */}
      <Card>
        <h2 className="mb-3 text-sm font-bold text-stone-900">
          افزودن حساب جدید
        </h2>
        <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-stone-600">
              نام حساب
            </label>
            <Input
              required
              placeholder="مثال: مهر، پاسارگاد، کارت شخصی"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-stone-600">
              نوع حساب
            </label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as AccountType)}
              className="min-h-11 w-full rounded-xl border border-stone-200 bg-white px-3 text-sm"
            >
              {ACCOUNT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {ACCOUNT_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-stone-600">
              نام‌های گفتاری جایگزین (با ویرگول جدا کنید)
            </label>
            <Input
              placeholder="مثال: بانک مهر، مهر ایران"
              value={aliasesText}
              onChange={(e) => setAliasesText(e.target.value)}
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-stone-600">
              موجودی اولیه به تومان (اختیاری)
            </label>
            <Input
              dir="ltr"
              inputMode="numeric"
              placeholder="خالی = نامشخص"
              value={openingBalance}
              onChange={(e) => setOpeningBalance(e.target.value)}
            />
          </div>

          <div className="flex justify-end sm:col-span-2">
            <Button type="submit" disabled={saving}>
              <Plus className="h-4 w-4" />
              <span>افزودن حساب</span>
            </Button>
          </div>
        </form>
      </Card>

      {/* Account List */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {accounts.length === 0 ? (
          <Card className="sm:col-span-2">
            <p className="py-6 text-center text-xs text-stone-500">
              هنوز حسابی ثبت نشده است. از دکمه‌های بالا یک حساب اضافه کنید.
            </p>
          </Card>
        ) : (
          accounts.map((acc) => {
            const bal = balanceMap.get(acc.id);
            const netChange = bal?.netChange ?? 0;

            return (
              <Card key={acc.id} className="flex flex-col justify-between gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                      <Wallet className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-stone-900">
                        {acc.name}
                      </p>
                      <p className="text-[11px] text-stone-500">
                        {ACCOUNT_TYPE_LABELS[acc.type]}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    title="بایگانی حساب"
                    aria-label={`بایگانی ${acc.name}`}
                    onClick={() => handleArchive(acc.id)}
                    className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
                  >
                    <Archive className="h-4 w-4" />
                  </button>
                </div>

                <div className="space-y-1 border-t border-stone-100 pt-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-stone-500">موجودی محاسبه‌شده:</span>
                    <span className="tabular-nums-fa font-bold text-stone-900">
                      {bal && bal.derivedBalance !== null
                        ? formatToman(bal.derivedBalance)
                        : "نامشخص (بدون موجودی اولیه)"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-stone-500">خالص گردش ثبت‌شده:</span>
                    <span
                      className={
                        netChange >= 0
                          ? "tabular-nums-fa font-medium text-emerald-700"
                          : "tabular-nums-fa font-medium text-rose-700"
                      }
                    >
                      {formatSignedToman(
                        netChange,
                        netChange > 0 ? "+" : netChange < 0 ? "-" : ""
                      )}
                    </span>
                  </div>
                </div>
              </Card>
            );
          })
        )}
      </div>
    </div>
  );
}
