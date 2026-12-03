import { MongoMemoryReplSet } from "mongodb-memory-server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { resetEnvCacheForTests } from "@/lib/env";
import { disconnectDatabaseForTests } from "@/lib/mongodb";
import { createUserAccount } from "@/modules/accounts/account.service";
import { registerUser } from "@/modules/auth/auth.service";
import { listUserDebts } from "@/modules/debts/debt.service";
import { computeFinancialSummary } from "@/modules/reports/summary.service";
import {
  confirmTransactionBatch,
  deleteUserTransaction,
  listUserTransactions,
  updateUserTransaction,
} from "@/modules/transactions/transaction.service";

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

describe("financial domain & MongoDB transactional integrity", () => {
  let userAId: string;
  let userBId: string;
  let mehrId: string;
  let pasargadId: string;
  let userBMehrId: string;

  beforeEach(async () => {
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const userA = await registerUser({
      name: "کاربر تست",
      email: `usera-${suffix}@example.com`,
      password: "Password123!",
    });
    const userB = await registerUser({
      name: "کاربر دوم",
      email: `userb-${suffix}@example.com`,
      password: "Password123!",
    });
    userAId = userA.userId;
    userBId = userB.userId;

    const mehr = await createUserAccount(userAId, {
      name: "مهر",
      aliases: ["بانک مهر", "کارت مهر"],
      type: "bank",
      openingBalance: 5_000_000,
    });
    const pasargad = await createUserAccount(userAId, {
      name: "پاسارگاد",
      aliases: ["بانک پاسارگاد"],
      type: "bank",
      openingBalance: 1_000_000,
    });
    const userBMehr = await createUserAccount(userBId, {
      name: "مهر",
      type: "bank",
    });

    mehrId = mehr.id;
    pasargadId = pasargad.id;
    userBMehrId = userBMehr.id;
  });

  it("handles Cases A, B, C, D without double counting and keeps debt balances consistent", async () => {
    // Case A (300k expense from Mehr) + Case B (2M borrowed from Ali into Mehr) + Case C (1M transfer Mehr -> Pasargad)
    const batch1 = await confirmTransactionBatch(userAId, {
      idempotencyKey: "idem-batch-1-abc",
      transactions: [
        {
          type: "expense",
          amount: 300_000,
          sourceAccountId: mehrId,
          category: "خوراکی",
          description: "خرید بستنی",
          occurredAt: "2026-12-03",
        },
        {
          type: "borrowed",
          amount: 2_000_000,
          destinationAccountId: mehrId,
          counterparty: "علی",
          category: "قرض",
          description: "دریافت قرض از علی",
          occurredAt: "2026-12-03",
        },
        {
          type: "transfer",
          amount: 1_000_000,
          sourceAccountId: mehrId,
          destinationAccountId: pasargadId,
          category: "انتقال",
          description: "انتقال از مهر به پاسارگاد",
          occurredAt: "2026-12-03",
        },
      ],
    });

    expect(batch1.replayed).toBe(false);
    expect(batch1.transactions).toHaveLength(3);

    const summaryAfter1 = await computeFinancialSummary(userAId);
    // Borrowed money & transfer must NOT inflate ordinary income/expense
    expect(summaryAfter1.ordinaryIncome).toBe(0);
    expect(summaryAfter1.ordinaryExpense).toBe(300_000);
    expect(summaryAfter1.borrowedTotal).toBe(2_000_000);
    expect(summaryAfter1.transfersTotal).toBe(1_000_000);
    expect(summaryAfter1.outstandingDebtTotal).toBe(2_000_000);

    // Mehr: 5,000,000 - 300,000 + 2,000,000 - 1,000,000 = 5,700,000
    const mehrSummary = summaryAfter1.accounts.find((a) => a.accountId === mehrId);
    // Pasargad: 1,000,000 + 1,000,000 = 2,000,000
    const pasargadSummary = summaryAfter1.accounts.find(
      (a) => a.accountId === pasargadId
    );
    expect(mehrSummary?.derivedBalance).toBe(5_700_000);
    expect(pasargadSummary?.derivedBalance).toBe(2_000_000);

    // Case D: Partial debt repayment (500k of 2M debt to Ali)
    const debts = await listUserDebts(userAId, { direction: "owed_by_me" });
    expect(debts).toHaveLength(1);
    const aliDebtId = debts[0]!.id;

    const batch2 = await confirmTransactionBatch(userAId, {
      idempotencyKey: "idem-batch-2-repay",
      transactions: [
        {
          type: "debt_repayment",
          amount: 500_000,
          sourceAccountId: mehrId,
          relatedDebtId: aliDebtId,
          counterparty: "علی",
          description: "بازپرداخت بخشی از بدهی به علی",
          occurredAt: "2026-12-03",
        },
      ],
    });
    expect(batch2.transactions).toHaveLength(1);

    const debtsAfterRepay = await listUserDebts(userAId, {
      direction: "owed_by_me",
    });
    expect(debtsAfterRepay[0]?.remainingAmount).toBe(1_500_000);
    expect(debtsAfterRepay[0]?.status).toBe("partial");

    const summaryAfter2 = await computeFinancialSummary(userAId);
    expect(summaryAfter2.ordinaryExpense).toBe(300_000); // repayment is not ordinary expense
    expect(summaryAfter2.debtRepaymentsTotal).toBe(500_000);
    expect(summaryAfter2.outstandingDebtTotal).toBe(1_500_000);

    // Deleting the repayment restores remainingAmount to 2,000,000
    await deleteUserTransaction(userAId, batch2.transactions[0]!.id);
    const debtsAfterDelete = await listUserDebts(userAId, {
      direction: "owed_by_me",
    });
    expect(debtsAfterDelete[0]?.remainingAmount).toBe(2_000_000);
    expect(debtsAfterDelete[0]?.status).toBe("open");
  });

  it("enforces Case G idempotency and rejects payload mismatch conflicts", async () => {
    const payload = {
      idempotencyKey: "idem-duplicate-test-1",
      transactions: [
        {
          type: "expense",
          amount: 250_000,
          sourceAccountId: mehrId,
          description: "خرید نان",
          occurredAt: "2026-12-03",
        },
      ],
    };

    const first = await confirmTransactionBatch(userAId, payload);
    const second = await confirmTransactionBatch(userAId, payload);

    expect(first.replayed).toBe(false);
    expect(second.replayed).toBe(true);
    expect(second.batchId).toBe(first.batchId);
    expect(second.transactions[0]?.id).toBe(first.transactions[0]?.id);

    const allTxs = await listUserTransactions(userAId);
    expect(allTxs).toHaveLength(1);

    // Same key with different payload -> Conflict
    await expect(
      confirmTransactionBatch(userAId, {
        idempotencyKey: "idem-duplicate-test-1",
        transactions: [
          {
            type: "expense",
            amount: 999_000,
            sourceAccountId: mehrId,
            description: "مبلغ متفاوت",
            occurredAt: "2026-12-03",
          },
        ],
      })
    ).rejects.toThrow(/متفاوتی/);
  });

  it("enforces Case H user ownership and prevents cross-user access or modification", async () => {
    const created = await confirmTransactionBatch(userBId, {
      idempotencyKey: "idem-user-b-1",
      transactions: [
        {
          type: "expense",
          amount: 100_000,
          sourceAccountId: userBMehrId,
          description: "خرید محرمانه کاربر ب",
          occurredAt: "2026-12-03",
        },
      ],
    });
    const userBTxId = created.transactions[0]!.id;

    // User A cannot list User B's transaction
    const userATxs = await listUserTransactions(userAId);
    expect(userATxs).toHaveLength(0);

    // User A cannot update or delete User B's transaction
    await expect(
      updateUserTransaction(userAId, userBTxId, { amount: 200_000 })
    ).rejects.toThrow();
    await expect(deleteUserTransaction(userAId, userBTxId)).rejects.toThrow();

    // User A cannot reference User B's account when creating a transaction
    await expect(
      confirmTransactionBatch(userAId, {
        idempotencyKey: "idem-cross-account",
        transactions: [
          {
            type: "expense",
            amount: 50_000,
            sourceAccountId: userBMehrId,
            description: "تلاش غیرمجاز",
            occurredAt: "2026-12-03",
          },
        ],
      })
    ).rejects.toThrow();
  });
});
