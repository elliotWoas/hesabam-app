import { redirect } from "next/navigation";
import { AccountsClient } from "@/components/shared/accounts-client";
import { listUserAccounts } from "@/modules/accounts/account.service";
import { getAuthenticatedUser } from "@/modules/auth/session";
import { computeFinancialSummary } from "@/modules/reports/summary.service";

export const dynamic = "force-dynamic";

export default async function AccountsPage() {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login");
  const [accounts, summary] = await Promise.all([
    listUserAccounts(user.userId),
    computeFinancialSummary(user.userId),
  ]);

  return (
    <AccountsClient initialAccounts={accounts} balances={summary.accounts} />
  );
}
