import { okJson, parseJsonBody, withApiHandler } from "@/lib/api-handler";
import { updateUserAccount } from "@/modules/accounts/account.service";
import { requireAuthenticatedUser } from "@/modules/auth/session";

export const PATCH = withApiHandler(async (request, context) => {
  const session = await requireAuthenticatedUser();
  const params = await context?.params;
  const id = params?.id ?? "";
  const body = await parseJsonBody(request);
  const account = await updateUserAccount(session.userId, id, body);
  return okJson({ account });
});
