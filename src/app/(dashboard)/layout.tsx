import { redirect } from "next/navigation";
import { AppShell } from "@/components/shared/app-shell";
import { getAuthenticatedUser } from "@/modules/auth/session";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getAuthenticatedUser();
  if (!user) {
    redirect("/login");
  }

  return <AppShell userName={user.name}>{children}</AppShell>;
}
