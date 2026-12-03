import { Types } from "mongoose";
import { getEnv } from "@/lib/env";
import { connectToDatabase } from "@/lib/mongodb";
import { formatDateFa, formatToman, getZonedDateString } from "@/lib/persian";
import { UserModel } from "@/modules/auth/user.model";
import {
  WeeklyReportModel,
  type WeeklyReportSummarySnapshot,
} from "@/modules/reports/report.model";
import {
  getConfiguredSmsAdapter,
  type SmsAdapter,
} from "@/modules/reports/sms.adapter";
import { computeFinancialSummary } from "@/modules/reports/summary.service";

export interface WeeklyPeriod {
  periodKey: string;
  periodStart: Date;
  periodEnd: Date;
  labelFa: string;
}

/**
 * Computes the 7-day Wednesday weekly report window ending on the most recent
 * Wednesday (or today if today is Wednesday) in the configured business timezone.
 */
export function getWednesdayReportPeriod(
  now = new Date(),
  timeZone = getEnv().APP_TIMEZONE
): WeeklyPeriod {
  const todayStr = getZonedDateString(now, timeZone);
  const anchor = new Date(`${todayStr}T12:00:00.000Z`);
  // 0 = Sun, 1 = Mon, 2 = Tue, 3 = Wed
  const weekday = anchor.getUTCDay();
  const daysSinceWednesday = (weekday - 3 + 7) % 7;

  const endAnchor = new Date(
    anchor.getTime() - daysSinceWednesday * 24 * 60 * 60 * 1000
  );
  const startAnchor = new Date(endAnchor.getTime() - 6 * 24 * 60 * 60 * 1000);

  const startKey = startAnchor.toISOString().slice(0, 10);
  const endKey = endAnchor.toISOString().slice(0, 10);

  // Use Tehran (+03:30) day boundaries converted to UTC
  const periodStart = new Date(`${startKey}T00:00:00+03:30`);
  const periodEnd = new Date(`${endKey}T23:59:59.999+03:30`);

  return {
    periodKey: `${startKey}_${endKey}`,
    periodStart,
    periodEnd,
    labelFa: `${formatDateFa(startAnchor, timeZone)} تا ${formatDateFa(endAnchor, timeZone)}`,
  };
}

export function formatWeeklyReportPersianMessage(
  userName: string,
  summary: WeeklyReportSummarySnapshot,
  periodLabel: string
): string {
  return [
    `گزارش هفتگی حسابم (${periodLabel})`,
    `سلام ${userName}`,
    `درآمد عادی: ${formatToman(summary.ordinaryIncome)}`,
    `هزینه عادی: ${formatToman(summary.ordinaryExpense)}`,
    `قرض گرفته‌شده: ${formatToman(summary.borrowedTotal)}`,
    `قرض داده‌شده: ${formatToman(summary.lentTotal)}`,
    `بازپرداخت بدهی: ${formatToman(summary.debtRepaymentsTotal)}`,
    `وصول طلب: ${formatToman(summary.receivableRepaymentsTotal)}`,
    `بدهی باقی‌مانده: ${formatToman(summary.outstandingDebtTotal)}`,
    `طلب باقی‌مانده: ${formatToman(summary.outstandingReceivableTotal)}`,
    `سررسید نزدیک: ${summary.upcomingDueCount} مورد`,
  ].join("\n");
}

function resolveRecipients(user: {
  phone: string | null;
  accountantPhone: string | null;
  weeklyReportRecipient: "self" | "accountant" | "both";
}): string[] {
  const targets: string[] = [];
  if (
    (user.weeklyReportRecipient === "self" ||
      user.weeklyReportRecipient === "both") &&
    user.phone
  ) {
    targets.push(user.phone);
  }
  if (
    (user.weeklyReportRecipient === "accountant" ||
      user.weeklyReportRecipient === "both") &&
    user.accountantPhone
  ) {
    targets.push(user.accountantPhone);
  }
  return [...new Set(targets)];
}

export interface WeeklyJobRunResult {
  periodKey: string;
  processedUsers: number;
  sent: number;
  skippedDuplicate: number;
  skippedNoRecipient: number;
  failed: number;
}

export async function runWeeklyWednesdayReports(options?: {
  now?: Date;
  smsAdapter?: SmsAdapter;
}): Promise<WeeklyJobRunResult> {
  await connectToDatabase();
  const env = getEnv();
  const period = getWednesdayReportPeriod(options?.now, env.APP_TIMEZONE);
  const adapter = options?.smsAdapter ?? getConfiguredSmsAdapter();

  const users = await UserModel.find({ weeklyReportEnabled: true }).lean();

  let sent = 0;
  let skippedDuplicate = 0;
  let skippedNoRecipient = 0;
  let failed = 0;

  for (const user of users) {
    const userId = String(user._id);

    const existing = await WeeklyReportModel.findOne({
      userId: user._id,
      periodKey: period.periodKey,
      reportType: "weekly_wednesday",
    }).lean();

    if (existing && existing.status === "sent") {
      skippedDuplicate++;
      continue;
    }

    const summaryFull = await computeFinancialSummary(userId, {
      from: period.periodStart,
      to: period.periodEnd,
    });

    const snapshot: WeeklyReportSummarySnapshot = {
      ordinaryIncome: summaryFull.ordinaryIncome,
      ordinaryExpense: summaryFull.ordinaryExpense,
      borrowedTotal: summaryFull.borrowedTotal,
      lentTotal: summaryFull.lentTotal,
      debtRepaymentsTotal: summaryFull.debtRepaymentsTotal,
      receivableRepaymentsTotal: summaryFull.receivableRepaymentsTotal,
      outstandingDebtTotal: summaryFull.outstandingDebtTotal,
      outstandingReceivableTotal: summaryFull.outstandingReceivableTotal,
      upcomingDueCount: summaryFull.upcomingDueCount,
    };

    const message = formatWeeklyReportPersianMessage(
      user.name,
      snapshot,
      period.labelFa
    );

    const recipients = resolveRecipients(user);
    if (recipients.length === 0) {
      await WeeklyReportModel.findOneAndUpdate(
        {
          userId: user._id,
          periodKey: period.periodKey,
          reportType: "weekly_wednesday",
        },
        {
          $set: {
            periodStart: period.periodStart,
            periodEnd: period.periodEnd,
            deliveryChannel: "disabled",
            recipientPhone: null,
            status: "skipped",
            summary: snapshot,
            messagePreview: message,
            errorMessage: "شماره تماس فعالی برای ارسال تنظیم نشده است.",
          },
          $inc: { attemptCount: 1 },
        },
        { upsert: true, new: true }
      );
      skippedNoRecipient++;
      continue;
    }

    let allDelivered = true;
    let lastChannel: "sms" | "test" | "disabled" = "test";
    let lastError: string | null = null;

    for (const phone of recipients) {
      const result = await adapter.send({ to: phone, message });
      lastChannel = result.channel;
      if (!result.delivered) {
        allDelivered = false;
        lastError = result.error ?? "خطا در ارسال پیامک";
      }
    }

    try {
      await WeeklyReportModel.findOneAndUpdate(
        {
          userId: user._id,
          periodKey: period.periodKey,
          reportType: "weekly_wednesday",
        },
        {
          $set: {
            periodStart: period.periodStart,
            periodEnd: period.periodEnd,
            deliveryChannel: lastChannel,
            recipientPhone: recipients.join(", "),
            status: allDelivered ? "sent" : "failed",
            summary: snapshot,
            messagePreview: message,
            errorMessage: allDelivered ? null : lastError,
            sentAt: allDelivered ? new Date() : null,
          },
          $inc: { attemptCount: 1 },
        },
        { upsert: true, new: true }
      );
    } catch (err) {
      // Unique index collision from concurrent worker
      if (
        typeof err === "object" &&
        err !== null &&
        (err as { code?: number }).code === 11000
      ) {
        skippedDuplicate++;
        continue;
      }
      throw err;
    }

    if (allDelivered) sent++;
    else failed++;
  }

  return {
    periodKey: period.periodKey,
    processedUsers: users.length,
    sent,
    skippedDuplicate,
    skippedNoRecipient,
    failed,
  };
}

export async function listUserWeeklyReports(userId: string) {
  await connectToDatabase();
  const docs = await WeeklyReportModel.find({
    userId: new Types.ObjectId(userId),
  })
    .sort({ periodEnd: -1 })
    .limit(20)
    .lean();

  return docs.map((d) => ({
    id: String(d._id),
    periodKey: d.periodKey,
    periodStart: d.periodStart.toISOString(),
    periodEnd: d.periodEnd.toISOString(),
    deliveryChannel: d.deliveryChannel,
    recipientPhone: d.recipientPhone,
    status: d.status,
    summary: d.summary,
    messagePreview: d.messagePreview,
    sentAt: d.sentAt ? d.sentAt.toISOString() : null,
  }));
}
