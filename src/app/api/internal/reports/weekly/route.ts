import crypto from "node:crypto";
import { okJson, withApiHandler } from "@/lib/api-handler";
import { requireCronSecret } from "@/lib/env";
import { AuthenticationError } from "@/lib/errors";
import { runWeeklyWednesdayReports } from "@/modules/reports/weekly-report.service";

function verifyBearerSecret(request: Request): void {
  const expected = requireCronSecret();
  const auth = request.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";

  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new AuthenticationError("Unauthorized internal report trigger");
  }
}

export const POST = withApiHandler(
  async (request) => {
    verifyBearerSecret(request);
    const result = await runWeeklyWednesdayReports();
    return okJson(result);
  },
  { checkOrigin: false }
);
