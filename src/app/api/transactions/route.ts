import { okJson, parseJsonBody, withApiHandler } from "@/lib/api-handler";
import { enforceRateLimit } from "@/lib/rate-limit";
import { requireAuthenticatedUser } from "@/modules/auth/session";
import {
  confirmTransactionBatch,
  listUserTransactions,
} from "@/modules/transactions/transaction.service";
import type { ConfirmedTransactionType } from "@/types/finance";

export const GET = withApiHandler(async (request) => {
  const session = await requireAuthenticatedUser();
  const url = new URL(request.url);
  const type = url.searchParams.get("type") as ConfirmedTransactionType | null;
  const accountId = url.searchParams.get("accountId") ?? undefined;
  const from = url.searchParams.get("from") ?? undefined;
  const to = url.searchParams.get("to") ?? undefined;
  const limitRaw = url.searchParams.get("limit");
  const limit = limitRaw ? Number(limitRaw) : undefined;

  const transactions = await listUserTransactions(session.userId, {
    type: type ?? undefined,
    accountId,
    from,
    to,
    limit: limit && Number.isFinite(limit) ? limit : undefined,
  });

  return okJson({ transactions });
});

export const POST = withApiHandler(async (request) => {
  const session = await requireAuthenticatedUser();
  enforceRateLimit({
    key: `tx:confirm:${session.userId}`,
    limit: 60,
    windowMs: 60_000,
  });

  const body = await parseJsonBody(request);
  const result = await confirmTransactionBatch(session.userId, body);
  return okJson(result, result.replayed ? 200 : 201);
});
