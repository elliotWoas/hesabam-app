import { describe, expect, it, vi } from "vitest";
import { GET as healthGet } from "@/app/api/health/route";
import { POST as weeklyPost } from "@/app/api/internal/reports/weekly/route";
import { GET as transactionsGet, POST as transactionsPost } from "@/app/api/transactions/route";
import { GET as accountsGet } from "@/app/api/accounts/route";
import { GET as debtsGet } from "@/app/api/debts/route";
import { POST as voiceParsePost } from "@/app/api/voice/parse/route";

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => undefined,
    set: () => undefined,
    delete: () => undefined,
  }),
}));

describe("API authentication and authorization guards", () => {
  it("returns 200 on health endpoint", async () => {
    const res = await healthGet();
    expect(res.status).toBe(200);
    const json = (await res.json()) as { ok: boolean };
    expect(json.ok).toBe(true);
  });

  it("rejects unauthenticated requests to user-owned endpoints with 401", async () => {
    const reqGet = new Request("http://localhost:3000/api/transactions");
    const reqPost = new Request("http://localhost:3000/api/transactions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });

    const responses = await Promise.all([
      transactionsGet(reqGet),
      transactionsPost(reqPost),
      accountsGet(new Request("http://localhost:3000/api/accounts")),
      debtsGet(new Request("http://localhost:3000/api/debts")),
      voiceParsePost(
        new Request("http://localhost:3000/api/voice/parse", { method: "POST" })
      ),
    ]);

    for (const res of responses) {
      expect(res.status).toBe(401);
      const body = (await res.json()) as { ok: boolean; error: { code: string } };
      expect(body.ok).toBe(false);
      expect(body.error.code).toBe("AUTHENTICATION_ERROR");
    }
  });

  it("rejects missing or invalid CRON_SECRET on internal weekly report trigger", async () => {
    process.env.CRON_SECRET = "strong-test-cron-secret-1234";
    const res = await weeklyPost(
      new Request("http://localhost:3000/api/internal/reports/weekly", {
        method: "POST",
        headers: { Authorization: "Bearer wrong-secret" },
      })
    );
    expect(res.status).toBe(401);
  });
});
