import { okJson, parseJsonBody, withApiHandler } from "@/lib/api-handler";
import { enforceRateLimit, getClientIp } from "@/lib/rate-limit";
import { loginUser } from "@/modules/auth/auth.service";
import { setSessionCookie } from "@/modules/auth/session";

export const POST = withApiHandler(async (request) => {
  enforceRateLimit({
    key: `auth:login:${getClientIp(request)}`,
    limit: 15,
    windowMs: 60_000,
  });

  const body = await parseJsonBody(request);
  const user = await loginUser(body);
  await setSessionCookie(user);
  return okJson({ user });
});
