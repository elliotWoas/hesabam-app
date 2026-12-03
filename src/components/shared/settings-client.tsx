"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut, Smartphone } from "lucide-react";
import { Button, Card, Input } from "@/components/ui/primitives";
import { formatDateShortFa } from "@/lib/persian";
import type { UserProfileDto } from "@/modules/auth/auth.service";

interface WeeklyReportItem {
  id: string;
  periodKey: string;
  deliveryChannel: string;
  status: string;
  messagePreview: string;
  sentAt: string | null;
}

export function SettingsClient({
  initialProfile,
  weeklyReports,
}: {
  initialProfile: UserProfileDto;
  weeklyReports: WeeklyReportItem[];
}) {
  const router = useRouter();
  const [name, setName] = useState(initialProfile.name);
  const [phone, setPhone] = useState(initialProfile.phone ?? "");
  const [accountantPhone, setAccountantPhone] = useState(
    initialProfile.accountantPhone ?? ""
  );
  const [weeklyReportEnabled, setWeeklyReportEnabled] = useState(
    initialProfile.weeklyReportEnabled
  );
  const [weeklyReportRecipient, setWeeklyReportRecipient] = useState(
    initialProfile.weeklyReportRecipient
  );
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    setError(null);

    try {
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          phone: phone.trim() || null,
          accountantPhone: accountantPhone.trim() || null,
          weeklyReportEnabled,
          weeklyReportRecipient,
        }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        error?: { message: string };
      };
      if (!res.ok || !json.ok) {
        setError(json.error?.message ?? "ذخیره تنظیمات انجام نشد.");
        return;
      }
      setMessage("تنظیمات با موفقیت ذخیره شد.");
      router.refresh();
    } catch {
      setError("خطا در ارتباط با سرور.");
    } finally {
      setSaving(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold text-stone-900">تنظیمات</h1>
          <p className="text-xs text-stone-500">{initialProfile.email}</p>
        </div>
        <Button variant="secondary" size="sm" onClick={handleLogout}>
          <LogOut className="h-4 w-4" />
          <span>خروج از حساب</span>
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

      {message && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800"
        >
          {message}
        </div>
      )}

      <Card>
        <h2 className="mb-3 text-sm font-bold text-stone-900">
          پروفایل و گزارش هفتگی چهارشنبه‌ها
        </h2>
        <form onSubmit={handleSave} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-stone-600">
                نام
              </label>
              <Input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-stone-600">
                شماره موبایل شما (برای پیامک گزارش)
              </label>
              <Input
                dir="ltr"
                placeholder="09123456789"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-stone-600">
                شماره موبایل حسابدار مجاز (اختیاری)
              </label>
              <Input
                dir="ltr"
                placeholder="09123456789"
                value={accountantPhone}
                onChange={(e) => setAccountantPhone(e.target.value)}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-stone-600">
                گیرنده گزارش هفتگی چهارشنبه
              </label>
              <select
                value={weeklyReportRecipient}
                onChange={(e) =>
                  setWeeklyReportRecipient(
                    e.target.value as "self" | "accountant" | "both"
                  )
                }
                className="min-h-11 w-full rounded-xl border border-stone-200 bg-white px-3 text-sm"
              >
                <option value="self">فقط خودم</option>
                <option value="accountant">فقط حسابدار</option>
                <option value="both">خودم و حسابدار</option>
              </select>
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 pt-1 text-xs font-medium text-stone-700">
            <input
              type="checkbox"
              checked={weeklyReportEnabled}
              onChange={(e) => setWeeklyReportEnabled(e.target.checked)}
              className="h-4 w-4 rounded border-stone-300 text-teal-700"
            />
            <span>
              ارسال خودکار خلاصه مالی هفتگی هر چهارشنبه (به وقت تهران)
            </span>
          </label>

          <div className="flex justify-end">
            <Button type="submit" disabled={saving}>
              {saving ? "در حال ذخیره..." : "ذخیره تنظیمات"}
            </Button>
          </div>
        </form>
      </Card>

      {/* Weekly Report History */}
      <Card>
        <h2 className="mb-3 text-sm font-bold text-stone-900">
          تاریخچه گزارش‌های چهارشنبه
        </h2>
        {weeklyReports.length === 0 ? (
          <p className="py-4 text-center text-xs text-stone-500">
            هنوز گزارش هفتگی ثبت نشده است.
          </p>
        ) : (
          <div className="space-y-3">
            {weeklyReports.map((rep) => (
              <div
                key={rep.id}
                className="rounded-xl border border-stone-200 bg-stone-50 p-3 text-xs"
              >
                <div className="flex items-center justify-between font-semibold text-stone-800">
                  <span>دوره {rep.periodKey}</span>
                  <span>
                    {rep.status === "sent"
                      ? `ارسال‌شده (${rep.deliveryChannel})`
                      : rep.status}
                    {rep.sentAt ? ` • ${formatDateShortFa(rep.sentAt)}` : ""}
                  </span>
                </div>
                <pre className="mt-2 whitespace-pre-wrap font-sans text-[11px] leading-relaxed text-stone-600">
                  {rep.messagePreview}
                </pre>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* PWA Installation Guide */}
      <Card>
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
            <Smartphone className="h-5 w-5" />
          </div>
          <div className="space-y-1.5 text-xs text-stone-600">
            <h2 className="text-sm font-bold text-stone-900">
              نصب حسابم روی گوشی (PWA)
            </h2>
            <p>
              <strong>اندروید (کروم):</strong> از منوی سه نقطه بالای مرورگر گزینه «نصب برنامه» یا «Add to Home screen» را بزنید.
            </p>
            <p>
              <strong>آیفون (سافاری):</strong> دکمه Share را بزنید و گزینه «Add to Home Screen» را انتخاب کنید تا مانند اپلیکیشن مستقل اجرا شود.
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
}
