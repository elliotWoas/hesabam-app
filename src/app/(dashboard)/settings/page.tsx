import { redirect } from "next/navigation";
import { SettingsClient } from "@/components/shared/settings-client";
import { getUserProfile } from "@/modules/auth/auth.service";
import { getAuthenticatedUser } from "@/modules/auth/session";
import { listUserWeeklyReports } from "@/modules/reports/weekly-report.service";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login");
  const [profile, weeklyReports] = await Promise.all([
    getUserProfile(user.userId),
    listUserWeeklyReports(user.userId),
  ]);

  return (
    <SettingsClient initialProfile={profile} weeklyReports={weeklyReports} />
  );
}
