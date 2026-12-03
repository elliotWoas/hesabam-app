import { MongoMemoryReplSet } from "mongodb-memory-server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resetEnvCacheForTests } from "@/lib/env";
import { disconnectDatabaseForTests } from "@/lib/mongodb";
import { createUserAccount } from "@/modules/accounts/account.service";
import { registerUser, updateUserProfile } from "@/modules/auth/auth.service";
import { TestSmsAdapter } from "@/modules/reports/sms.adapter";
import {
  getWednesdayReportPeriod,
  listUserWeeklyReports,
  runWeeklyWednesdayReports,
} from "@/modules/reports/weekly-report.service";
import { confirmTransactionBatch } from "@/modules/transactions/transaction.service";

let replSet: MongoMemoryReplSet;

beforeAll(async () => {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  process.env.MONGODB_URI = replSet.getUri();
  process.env.AUTH_SECRET = "test-secret-key-at-least-32-characters-long!";
  resetEnvCacheForTests();
});

afterAll(async () => {
  await disconnectDatabaseForTests();
  if (replSet) {
    await replSet.stop();
  }
});

describe("Wednesday weekly report generation and duplicate delivery prevention", () => {
  it("computes Wednesday report period in Asia/Tehran and prevents duplicate delivery", async () => {
    const wednesdayMorningTehran = new Date("2026-12-02T05:30:00.000Z"); // Wed 09:00 Asia/Tehran
    const period = getWednesdayReportPeriod(wednesdayMorningTehran, "Asia/Tehran");
    expect(period.periodKey).toBe("2026-11-26_2026-12-02");

    const user = await registerUser({
      name: "سارا",
      email: "sara-report@example.com",
      password: "Password123!",
    });
    await updateUserProfile(user.userId, {
      phone: "09123456789",
      weeklyReportEnabled: true,
      weeklyReportRecipient: "self",
    });

    const acc = await createUserAccount(user.userId, {
      name: "مهر",
      type: "bank",
    });

    await confirmTransactionBatch(user.userId, {
      idempotencyKey: "report-tx-1",
      transactions: [
        {
          type: "income",
          amount: 10_000_000,
          destinationAccountId: acc.id,
          description: "درآمد هفته",
          occurredAt: "2026-11-30",
        },
        {
          type: "borrowed",
          amount: 3_000_000,
          destinationAccountId: acc.id,
          counterparty: "مینا",
          description: "قرض",
          occurredAt: "2026-12-01",
        },
        {
          type: "expense",
          amount: 400_000,
          sourceAccountId: acc.id,
          description: "خرید",
          occurredAt: "2026-12-02",
        },
      ],
    });

    const smsAdapter = new TestSmsAdapter();

    const firstRun = await runWeeklyWednesdayReports({
      now: wednesdayMorningTehran,
      smsAdapter,
    });
    expect(firstRun.sent).toBe(1);
    expect(firstRun.skippedDuplicate).toBe(0);
    expect(smsAdapter.sentMessages).toHaveLength(1);

    // Second run for the same Wednesday period must NOT send duplicate SMS
    const secondRun = await runWeeklyWednesdayReports({
      now: wednesdayMorningTehran,
      smsAdapter,
    });
    expect(secondRun.sent).toBe(0);
    expect(secondRun.skippedDuplicate).toBe(1);
    expect(smsAdapter.sentMessages).toHaveLength(1);

    const history = await listUserWeeklyReports(user.userId);
    expect(history).toHaveLength(1);
    expect(history[0]?.summary.ordinaryIncome).toBe(10_000_000);
    expect(history[0]?.summary.ordinaryExpense).toBe(400_000);
    expect(history[0]?.summary.borrowedTotal).toBe(3_000_000);
    expect(history[0]?.summary.outstandingDebtTotal).toBe(3_000_000);
  });
});
