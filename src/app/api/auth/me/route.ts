import { okJson, parseJsonBody, withApiHandler } from "@/lib/api-handler";
import { getUserProfile, updateUserProfile } from "@/modules/auth/auth.service";
import { requireAuthenticatedUser } from "@/modules/auth/session";

export const GET = withApiHandler(async () => {
  const session = await requireAuthenticatedUser();
  const profile = await getUserProfile(session.userId);
  return okJson({ profile });
});

export const PATCH = withApiHandler(async (request) => {
  const session = await requireAuthenticatedUser();
  const body = await parseJsonBody(request);
  const profile = await updateUserProfile(session.userId, body);
  return okJson({ profile });
});
