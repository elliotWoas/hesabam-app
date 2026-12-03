import { redirect } from "next/navigation";
import { TransactionsClient } from "@/components/shared/transactions-client";
import { getEnv } from "@/lib/env";
import { getZonedDateString } from "@/lib/persian";
import { listUserAccounts } from "@/modules/accounts/account.service";
import { getAuthenticatedUser } from "@/modules/auth/session";
import { listUserDebts } from "@/modules/debts/debt.service";
import { listUserTransactions } from "@/modules/transactions/transaction.service";

export const dynamic = "force-dynamic";

export default async function TransactionsPage({
  searchParams,
}: {
  searchParams: Promise<{ manual?: string }>;
}) {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login");
  const params = await searchParams;
  const defaultDate = getZonedDateString(new Date(), getEnv().APP_TIMEZONE);

  const [transactions, accounts, debts] = await Promise.all([
    listUserTransactions(user.userId, { limit: 150 }),
    listUserAccounts(user.userId),
    listUserDebts(user.userId),
  ]);

  return (
    <TransactionsClient
      initialTransactions={transactions}
      accounts={accounts}
      debts={debts}
      defaultDate={defaultDate}
      openManualInitially={params.manual === "1"}
    />
  );
}
