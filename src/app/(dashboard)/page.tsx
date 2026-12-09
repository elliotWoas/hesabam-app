import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertCircle, ArrowLeft, PlusCircle } from "lucide-react";
import { VoiceWorkbench } from "@/components/shared/voice-workbench";
import { Card } from "@/components/ui/primitives";
import { getEnv } from "@/lib/env";
import {
  formatDateShortFa,
  formatSignedToman,
  formatToman,
  getZonedDateString,
} from "@/lib/persian";
import {
  cn,
  getTransactionBadgeClass,
  getTransactionSign,
  TRANSACTION_TYPE_LABELS,
} from "@/lib/ui";
import { listUserAccounts } from "@/modules/accounts/account.service";
import { getAuthenticatedUser } from "@/modules/auth/session";
import {
  getUpcomingDueDebts,
  listUserDebts,
} from "@/modules/debts/debt.service";
import { computeFinancialSummary } from "@/modules/reports/summary.service";
import { listUserTransactions } from "@/modules/transactions/transaction.service";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login");
  const env = getEnv();
  const defaultDate = getZonedDateString(new Date(), env.APP_TIMEZONE);

  const [accounts, debts, recentTransactions, summary, upcomingDebts] =
    await Promise.all([
      listUserAccounts(user.userId),
      listUserDebts(user.userId),
      listUserTransactions(user.userId, { limit: 5 }),
      computeFinancialSummary(user.userId),
      getUpcomingDueDebts(user.userId, 7),
    ]);

  const accountNameById = new Map(accounts.map((a) => [a.id, a.name]));

  return (
    <div className="space-y-5">
      {accounts.length === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-teal-200 bg-teal-50/70 px-4 py-3 text-xs text-teal-900">
          <p>
            برای شروع دقیق‌تر، حساب‌های بانکی یا نقدی خود (مثلاً مهر، پاسارگاد یا نقدی) را اضافه کنید.
          </p>
          <Link
            href="/accounts"
            className="inline-flex items-center gap-1 rounded-xl bg-teal-700 px-3 py-1.5 font-medium text-white hover:bg-teal-800"
          >
            <span>افزودن حساب</span>
            <ArrowLeft className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}

      <VoiceWorkbench
        initialAccounts={accounts}
        initialDebts={debts}
        defaultDate={defaultDate}
        maxDurationSeconds={env.MAX_AUDIO_DURATION_SECONDS}
        developmentSttModel={env.NODE_ENV === "development" ? env.AVALAI_STT_MODEL : null}
      />

      {/* Concise Financial Summary */}
      <section aria-label="خلاصه مالی" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card className="p-3.5">
          <p className="text-[11px] text-stone-500">درآمد عادی</p>
          <p className="tabular-nums-fa mt-1 text-sm font-bold text-emerald-700">
            {formatToman(summary.ordinaryIncome)}
          </p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] text-stone-500">هزینه عادی</p>
          <p className="tabular-nums-fa mt-1 text-sm font-bold text-rose-700">
            {formatToman(summary.ordinaryExpense)}
          </p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] text-stone-500">بدهی باز</p>
          <p className="tabular-nums-fa mt-1 text-sm font-bold text-amber-800">
            {formatToman(summary.outstandingDebtTotal)}
          </p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] text-stone-500">طلب باز</p>
          <p className="tabular-nums-fa mt-1 text-sm font-bold text-sky-700">
            {formatToman(summary.outstandingReceivableTotal)}
          </p>
        </Card>
      </section>

      {/* Upcoming Due Reminders */}
      {upcomingDebts.length > 0 && (
        <Card className="border-amber-200 bg-amber-50/40">
          <div className="mb-2.5 flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
              <AlertCircle className="h-4 w-4 text-amber-700" />
              <span>یادآوری سررسیدهای پیش‌رو</span>
            </div>
            <Link
              href="/debts"
              className="text-xs font-medium text-amber-900 hover:underline"
            >
              مدیریت بدهی‌ها
            </Link>
          </div>
          <div className="space-y-2">
            {upcomingDebts.map((debt) => (
              <div
                key={debt.id}
                className="flex items-center justify-between rounded-xl bg-white/90 px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-semibold text-stone-900">
                    {debt.counterparty}
                  </span>
                  <span className="mr-2 text-stone-500">
                    ({debt.direction === "owed_by_me" ? "بدهی من" : "طلب من"})
                  </span>
                </div>
                <div className="text-left">
                  <span className="tabular-nums-fa font-bold text-stone-800">
                    {formatToman(debt.remainingAmount)}
                  </span>
                  {debt.dueDate && (
                    <span className="mr-2 text-[11px] text-amber-800">
                      سررسید {formatDateShortFa(debt.dueDate)}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Recent Transactions */}
      <Card>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-bold text-stone-900">تراکنش‌های اخیر</h2>
          <div className="flex items-center gap-3">
            <Link
              href="/transactions?manual=1"
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              <span>ثبت دستی</span>
            </Link>
            <Link
              href="/transactions"
              className="text-xs font-medium text-stone-600 hover:underline"
            >
              مشاهده همه
            </Link>
          </div>
        </div>

        {recentTransactions.length === 0 ? (
          <p className="py-6 text-center text-xs text-stone-500">
            هنوز تراکنشی ثبت نشده است. با میکروفون بالا اولین مورد را ثبت کنید.
          </p>
        ) : (
          <div className="divide-y divide-stone-100">
            {recentTransactions.map((tx) => {
              const sign = getTransactionSign(tx.type);
              const src = tx.sourceAccountId
                ? accountNameById.get(tx.sourceAccountId)
                : null;
              const dst = tx.destinationAccountId
                ? accountNameById.get(tx.destinationAccountId)
                : null;
              const accLabel =
                src && dst ? `${src} ← ${dst}` : src || dst || "بدون حساب";

              return (
                <div
                  key={tx.id}
                  className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-1"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-stone-900">
                      {tx.description}
                    </p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-stone-500">
                      <span
                        className={cn(
                          "rounded-md border px-1.5 py-0.5 font-medium",
                          getTransactionBadgeClass(tx.type)
                        )}
                      >
                        {TRANSACTION_TYPE_LABELS[tx.type]}
                      </span>
                      <span>{accLabel}</span>
                      <span>•</span>
                      <span>{formatDateShortFa(tx.occurredAt)}</span>
                    </div>
                  </div>
                  <p
                    className={cn(
                      "tabular-nums-fa shrink-0 text-sm font-bold",
                      sign === "+"
                        ? "text-emerald-700"
                        : sign === "-"
                          ? "text-rose-700"
                          : "text-stone-800"
                    )}
                  >
                    {formatSignedToman(tx.amount, sign)}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
