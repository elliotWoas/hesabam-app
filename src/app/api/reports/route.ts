import { okJson, withApiHandler } from "@/lib/api-handler";
import { requireAuthenticatedUser } from "@/modules/auth/session";
import { computeFinancialSummary } from "@/modules/reports/summary.service";
import { listUserWeeklyReports } from "@/modules/reports/weekly-report.service";

export const GET = withApiHandler(async () => {
  const session = await requireAuthenticatedUser();
  const [summary, weeklyReports] = await Promise.all([
    computeFinancialSummary(session.userId),
    listUserWeeklyReports(session.userId),
  ]);
  return okJson({ summary, weeklyReports });
});
