import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { getEnv, requireAuthSecret } from "@/lib/env";
import { AuthenticationError, AuthorizationError } from "@/lib/errors";

export const SESSION_COOKIE_NAME = "hesabam_session";
const SESSION_DURATION_SECONDS = 7 * 24 * 60 * 60;

export interface SessionUser {
  userId: string;
  email: string;
  name: string;
}

function getSecretKey(): Uint8Array {
  return new TextEncoder().encode(requireAuthSecret());
}

export async function createSessionToken(user: SessionUser): Promise<string> {
  return new SignJWT({
    email: user.email,
    name: user.name,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.userId)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DURATION_SECONDS}s`)
    .sign(getSecretKey());
}

export async function verifySessionToken(
  token: string
): Promise<SessionUser | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey(), {
      algorithms: ["HS256"],
    });
    if (
      typeof payload.sub !== "string" ||
      typeof payload.email !== "string" ||
      typeof payload.name !== "string"
    ) {
      return null;
    }
    return {
      userId: payload.sub,
      email: payload.email,
      name: payload.name,
    };
  } catch {
    return null;
  }
}

export async function setSessionCookie(user: SessionUser): Promise<void> {
  const token = await createSessionToken(user);
  const store = await cookies();
  store.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: getEnv().NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DURATION_SECONDS,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE_NAME);
}

export async function getAuthenticatedUser(): Promise<SessionUser | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifySessionToken(token);
}

export async function requireAuthenticatedUser(): Promise<SessionUser> {
  const user = await getAuthenticatedUser();
  if (!user) {
    throw new AuthenticationError();
  }
  return user;
}

/**
 * Verifies Origin on mutating browser requests to protect against CSRF.
 */
export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (!origin) return; // Non-browser clients / same-origin fetch without Origin header

  const host = request.headers.get("host");
  const authUrl = getEnv().AUTH_URL;
  try {
    const originHost = new URL(origin).host;
    const allowedHosts = new Set<string>();
    if (host) allowedHosts.add(host);
    if (authUrl) allowedHosts.add(new URL(authUrl).host);
    if (!allowedHosts.has(originHost)) {
      throw new AuthorizationError("درخواست از مبدأ غیرمجاز رد شد.");
    }
  } catch (err) {
    if (err instanceof AuthorizationError) throw err;
    throw new AuthorizationError("درخواست از مبدأ نامعتبر رد شد.");
  }
}
