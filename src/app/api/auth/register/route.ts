import { okJson, parseJsonBody, withApiHandler } from "@/lib/api-handler";
import { enforceRateLimit, getClientIp } from "@/lib/rate-limit";
import { registerUser } from "@/modules/auth/auth.service";
import { setSessionCookie } from "@/modules/auth/session";

export const POST = withApiHandler(async (request) => {
  enforceRateLimit({
    key: `auth:register:${getClientIp(request)}`,
    limit: 10,
    windowMs: 60_000,
  });

  const body = await parseJsonBody(request);
  const user = await registerUser(body);
  await setSessionCookie(user);
  return okJson({ user }, 201);
});
