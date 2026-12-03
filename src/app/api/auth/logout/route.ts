import { okJson, withApiHandler } from "@/lib/api-handler";
import { clearSessionCookie } from "@/modules/auth/session";

export const POST = withApiHandler(async () => {
  await clearSessionCookie();
  return okJson({ loggedOut: true });
});
