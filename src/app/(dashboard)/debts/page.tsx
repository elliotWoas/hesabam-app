import { redirect } from "next/navigation";
import { DebtsClient } from "@/components/shared/debts-client";
import { getEnv } from "@/lib/env";
import { getZonedDateString } from "@/lib/persian";
import { listUserAccounts } from "@/modules/accounts/account.service";
import { getAuthenticatedUser } from "@/modules/auth/session";
import { listUserDebts } from "@/modules/debts/debt.service";

export const dynamic = "force-dynamic";

export default async function DebtsPage() {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login");
  const defaultDate = getZonedDateString(new Date(), getEnv().APP_TIMEZONE);

  const [debts, accounts] = await Promise.all([
    listUserDebts(user.userId),
    listUserAccounts(user.userId),
  ]);

  return (
    <DebtsClient
      initialDebts={debts}
      accounts={accounts}
      defaultDate={defaultDate}
    />
  );
}
