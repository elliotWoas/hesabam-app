import { Types } from "mongoose";
import { connectToDatabase } from "@/lib/mongodb";
import { AccountModel } from "@/modules/accounts/account.model";
import { DebtModel } from "@/modules/debts/debt.model";
import { TransactionModel } from "@/modules/transactions/transaction.model";
import type { AccountType } from "@/types/finance";

export interface AccountBalanceSummary {
  accountId: string;
  name: string;
  type: AccountType;
  openingBalance: number | null;
  netChange: number;
  derivedBalance: number | null; // null if openingBalance is unknown
}

export interface FinancialSummary {
  ordinaryIncome: number;
  ordinaryExpense: number;
  borrowedTotal: number;
  lentTotal: number;
  debtRepaymentsTotal: number;
  receivableRepaymentsTotal: number;
  transfersTotal: number;
  netCashFlow: number;
  outstandingDebtTotal: number;
  outstandingReceivableTotal: number;
  upcomingDueCount: number;
  accounts: AccountBalanceSummary[];
}

export async function computeFinancialSummary(
  userId: string,
  options: { from?: Date; to?: Date } = {}
): Promise<FinancialSummary> {
  await connectToDatabase();
  const userObjectId = new Types.ObjectId(userId);

  const txFilter: Record<string, unknown> = { userId: userObjectId };
  if (options.from || options.to) {
    const range: Record<string, Date> = {};
    if (options.from) range.$gte = options.from;
    if (options.to) range.$lte = options.to;
    txFilter.occurredAt = range;
  }

  const [accounts, allTransactions, openDebts] = await Promise.all([
    AccountModel.find({ userId: userObjectId, isArchived: false })
      .sort({ createdAt: 1 })
      .lean(),
    TransactionModel.find(txFilter).lean(),
    DebtModel.find({
      userId: userObjectId,
      status: { $in: ["open", "partial"] },
      remainingAmount: { $gt: 0 },
    }).lean(),
  ]);

  let ordinaryIncome = 0;
  let ordinaryExpense = 0;
  let borrowedTotal = 0;
  let lentTotal = 0;
  let debtRepaymentsTotal = 0;
  let receivableRepaymentsTotal = 0;
  let transfersTotal = 0;

  const accountNetChange = new Map<string, number>();

  const addDelta = (accountId: Types.ObjectId | null, delta: number) => {
    if (!accountId) return;
    const key = String(accountId);
    accountNetChange.set(key, (accountNetChange.get(key) ?? 0) + delta);
  };

  for (const tx of allTransactions) {
    switch (tx.type) {
      case "income":
        ordinaryIncome += tx.amount;
        addDelta(tx.destinationAccountId, tx.amount);
        break;
      case "expense":
        ordinaryExpense += tx.amount;
        addDelta(tx.sourceAccountId, -tx.amount);
        break;
      case "borrowed":
        borrowedTotal += tx.amount;
        addDelta(tx.destinationAccountId, tx.amount);
        break;
      case "lent":
        lentTotal += tx.amount;
        addDelta(tx.sourceAccountId, -tx.amount);
        break;
      case "debt_repayment":
        debtRepaymentsTotal += tx.amount;
        addDelta(tx.sourceAccountId, -tx.amount);
        break;
      case "receivable_repayment":
        receivableRepaymentsTotal += tx.amount;
        addDelta(tx.destinationAccountId, tx.amount);
        break;
      case "transfer":
        transfersTotal += tx.amount;
        addDelta(tx.sourceAccountId, -tx.amount);
        addDelta(tx.destinationAccountId, tx.amount);
        break;
      case "debt_created":
      case "receivable_created":
        // Obligation created without immediate cash movement
        break;
    }
  }

  // If period-filtered summary is requested, compute all-time account balances separately
  let allTimeNetChange = accountNetChange;
  if (options.from || options.to) {
    allTimeNetChange = new Map<string, number>();
    const fullTxs = await TransactionModel.find({ userId: userObjectId }).lean();
    for (const tx of fullTxs) {
      if (tx.destinationAccountId) {
        const k = String(tx.destinationAccountId);
        if (
          tx.type === "income" ||
          tx.type === "borrowed" ||
          tx.type === "receivable_repayment" ||
          tx.type === "transfer"
        ) {
          allTimeNetChange.set(k, (allTimeNetChange.get(k) ?? 0) + tx.amount);
        }
      }
      if (tx.sourceAccountId) {
        const k = String(tx.sourceAccountId);
        if (
          tx.type === "expense" ||
          tx.type === "lent" ||
          tx.type === "debt_repayment" ||
          tx.type === "transfer"
        ) {
          allTimeNetChange.set(k, (allTimeNetChange.get(k) ?? 0) - tx.amount);
        }
      }
    }
  }

  const netCashFlow =
    ordinaryIncome +
    borrowedTotal +
    receivableRepaymentsTotal -
    (ordinaryExpense + lentTotal + debtRepaymentsTotal);

  let outstandingDebtTotal = 0;
  let outstandingReceivableTotal = 0;
  let upcomingDueCount = 0;
  const horizon = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  for (const debt of openDebts) {
    if (debt.direction === "owed_by_me") {
      outstandingDebtTotal += debt.remainingAmount;
    } else {
      outstandingReceivableTotal += debt.remainingAmount;
    }
    if (debt.dueDate && debt.dueDate <= horizon) {
      upcomingDueCount++;
    }
  }

  const accountSummaries: AccountBalanceSummary[] = accounts.map((acc) => {
    const netChange = allTimeNetChange.get(String(acc._id)) ?? 0;
    const opening =
      acc.openingBalance !== null && acc.openingBalance !== undefined
        ? acc.openingBalance
        : null;
    return {
      accountId: String(acc._id),
      name: acc.name,
      type: acc.type,
      openingBalance: opening,
      netChange,
      derivedBalance: opening !== null ? opening + netChange : null,
    };
  });

  return {
    ordinaryIncome,
    ordinaryExpense,
    borrowedTotal,
    lentTotal,
    debtRepaymentsTotal,
    receivableRepaymentsTotal,
    transfersTotal,
    netCashFlow,
    outstandingDebtTotal,
    outstandingReceivableTotal,
    upcomingDueCount,
    accounts: accountSummaries,
  };
}
