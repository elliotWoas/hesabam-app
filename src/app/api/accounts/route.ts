import { okJson, parseJsonBody, withApiHandler } from "@/lib/api-handler";
import {
  createUserAccount,
  listUserAccounts,
} from "@/modules/accounts/account.service";
import { requireAuthenticatedUser } from "@/modules/auth/session";

export const GET = withApiHandler(async (request) => {
  const session = await requireAuthenticatedUser();
  const includeArchived =
    new URL(request.url).searchParams.get("includeArchived") === "true";
  const accounts = await listUserAccounts(session.userId, { includeArchived });
  return okJson({ accounts });
});

export const POST = withApiHandler(async (request) => {
  const session = await requireAuthenticatedUser();
  const body = await parseJsonBody(request);
  const account = await createUserAccount(session.userId, body);
  return okJson({ account }, 201);
});
