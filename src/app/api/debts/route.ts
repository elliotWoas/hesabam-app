import { okJson, parseJsonBody, withApiHandler } from "@/lib/api-handler";
import { requireAuthenticatedUser } from "@/modules/auth/session";
import {
  createManualDebt,
  listUserDebts,
} from "@/modules/debts/debt.service";
import type { DebtDirection, DebtStatus } from "@/types/finance";

export const GET = withApiHandler(async (request) => {
  const session = await requireAuthenticatedUser();
  const url = new URL(request.url);
  const direction = (url.searchParams.get("direction") as DebtDirection | null) ?? undefined;
  const status = (url.searchParams.get("status") as DebtStatus | null) ?? undefined;

  const debts = await listUserDebts(session.userId, { direction, status });
  return okJson({ debts });
});

export const POST = withApiHandler(async (request) => {
  const session = await requireAuthenticatedUser();
  const body = await parseJsonBody(request);
  const debt = await createManualDebt(session.userId, body);
  return okJson({ debt }, 201);
});
