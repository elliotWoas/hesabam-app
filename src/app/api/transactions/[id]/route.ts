import { okJson, parseJsonBody, withApiHandler } from "@/lib/api-handler";
import { requireAuthenticatedUser } from "@/modules/auth/session";
import {
  deleteUserTransaction,
  updateUserTransaction,
} from "@/modules/transactions/transaction.service";

export const PATCH = withApiHandler(async (request, context) => {
  const session = await requireAuthenticatedUser();
  const params = await context?.params;
  const id = params?.id ?? "";
  const body = await parseJsonBody(request);
  const transaction = await updateUserTransaction(session.userId, id, body);
  return okJson({ transaction });
});

export const DELETE = withApiHandler(async (_request, context) => {
  const session = await requireAuthenticatedUser();
  const params = await context?.params;
  const id = params?.id ?? "";
  const result = await deleteUserTransaction(session.userId, id);
  return okJson(result);
});
