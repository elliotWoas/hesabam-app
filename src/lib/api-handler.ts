import { NextResponse } from "next/server";
import { toPublicErrorResponse, ValidationError } from "@/lib/errors";
import { assertSameOrigin } from "@/modules/auth/session";

export function okJson<T>(data: T, status = 200): NextResponse {
  return NextResponse.json({ ok: true, data }, { status });
}

export async function parseJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new ValidationError("بدنه درخواست JSON معتبر نیست.");
  }
}

export function withApiHandler(
  handler: (request: Request, context?: { params: Promise<Record<string, string>> }) => Promise<NextResponse>,
  options: { checkOrigin?: boolean } = {}
) {
  return async (
    request: Request,
    context?: { params: Promise<Record<string, string>> }
  ): Promise<NextResponse> => {
    try {
      if (
        options.checkOrigin !== false &&
        request.method !== "GET" &&
        request.method !== "HEAD"
      ) {
        assertSameOrigin(request);
      }
      return await handler(request, context);
    } catch (err) {
      const { status, body } = toPublicErrorResponse(err);
      return NextResponse.json(body, { status });
    }
  };
}
