import { okJson, parseJsonBody, withApiHandler } from "@/lib/api-handler";
import { requireAuthenticatedUser } from "@/modules/auth/session";
import { updateUserDebt } from "@/modules/debts/debt.service";

export const PATCH = withApiHandler(async (request, context) => {
  const session = await requireAuthenticatedUser();
  const params = await context?.params;
  const id = params?.id ?? "";
  const body = await parseJsonBody(request);
  const debt = await updateUserDebt(session.userId, id, body);
  return okJson({ debt });
});
