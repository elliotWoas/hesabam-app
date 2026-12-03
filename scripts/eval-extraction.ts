import { getEnv } from "../src/lib/env";
import { AvalAIExtractionProvider } from "../src/modules/ai/extraction/extraction.service";
import {
  EVAL_ACCOUNTS,
  EVAL_DEBTS,
  PERSIAN_EVAL_CASES,
} from "../tests/fixtures/persian-eval-cases";

async function main() {
  const env = getEnv();
  if (!env.AVALAI_API_KEY) {
    console.error("AVALAI_API_KEY is required to run live extraction evaluation.");
    process.exit(1);
  }

  const limit = Number(process.env.EVAL_LIMIT ?? PERSIAN_EVAL_CASES.length);
  const cases = PERSIAN_EVAL_CASES.slice(0, limit);
  const provider = new AvalAIExtractionProvider();

  let jsonSuccess = 0;
  let countExact = 0;
  let typeExact = 0;
  let amountExact = 0;
  let totalTxChecked = 0;
  let totalLatency = 0;

  for (const c of cases) {
    try {
      const res = await provider.extract({
        transcript: c.transcript,
        accounts: EVAL_ACCOUNTS,
        debts: EVAL_DEBTS,
        referenceDate: "2026-12-03",
        timezone: "Asia/Tehran",
      });
      jsonSuccess++;
      totalLatency += res.latencyMs;

      if (res.data.transactions.length === c.expected.transactions.length) {
        countExact++;
      }

      const minLen = Math.min(
        res.data.transactions.length,
        c.expected.transactions.length
      );
      for (let i = 0; i < minLen; i++) {
        totalTxChecked++;
        const got = res.data.transactions[i]!;
        const exp = c.expected.transactions[i]!;
        if (got.type === exp.type) typeExact++;
        if (got.amount === exp.amount) amountExact++;
      }
      console.log(`[OK] ${c.id}: ${res.latencyMs}ms (got=${res.data.transactions.length}, exp=${c.expected.transactions.length})`);
    } catch (err) {
      console.error(`[FAIL] ${c.id}:`, err instanceof Error ? err.message : err);
    }
  }

  console.log("\n=== EVALUATION SUMMARY ===");
  console.log(`Model: ${env.AVALAI_EXTRACTION_MODEL} (${env.AVALAI_EXTRACTION_ENDPOINT})`);
  console.log(`Cases: ${cases.length}`);
  console.log(`JSON/Zod success: ${jsonSuccess}/${cases.length}`);
  console.log(`Transaction count exact: ${countExact}/${cases.length}`);
  console.log(`Transaction type exact: ${typeExact}/${totalTxChecked}`);
  console.log(`Amount exact-match: ${amountExact}/${totalTxChecked}`);
  console.log(`Avg latency: ${Math.round(totalLatency / Math.max(1, jsonSuccess))}ms`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
