import OpenAI from "openai";
import { EXTRACTION_JSON_SCHEMA, EXTRACTION_SCHEMA_NAME } from "../src/modules/ai/extraction/schema";

interface ModelInfo {
  id: string;
  owned_by?: string;
}

async function main() {
  const apiKey = process.env.AVALAI_API_KEY;
  const baseURL = process.env.AVALAI_BASE_URL || "https://api.avalai.ir/v1";

  if (!apiKey) {
    console.error("AVALAI_API_KEY is not set. Set AVALAI_API_KEY to inspect live AvalAI models.");
    process.exit(1);
  }

  const client = new OpenAI({ apiKey, baseURL, timeout: 20000 });
  const list = await client.models.list();
  const models: ModelInfo[] = list.data.map((m) => ({
    id: m.id,
    owned_by: m.owned_by,
  }));

  const sttCandidates = models.filter((m) =>
    /(whisper|scribe|transcribe)/i.test(m.id)
  );
  const extractionCandidates = models.filter((m) =>
    /(gpt-5-nano|gpt-5-mini|gpt-4o-mini|gemini-2\.5-flash-lite|gemini-3\.5-flash-lite|deepseek-flash|deepseek-v4)/i.test(
      m.id
    )
  );

  console.log(`Total models listed: ${models.length}`);
  console.log("\nSTT candidates:");
  for (const m of sttCandidates) {
    console.log(`  - ${m.id} (${m.owned_by ?? "unknown"})`);
  }

  console.log("\nExtraction candidates:");
  for (const m of extractionCandidates) {
    console.log(`  - ${m.id} (${m.owned_by ?? "unknown"})`);
  }

  if (process.argv.includes("--probe")) {
    const model = process.env.AVALAI_EXTRACTION_MODEL || "gpt-5-nano";
    console.log(`\nProbing structured output for ${model}...`);
    try {
      const res = await client.responses.create({
        model,
        instructions: "Extract test JSON.",
        input: "سیصد هزار تومن از مهر بستنی خریدم.",
        text: {
          format: {
            type: "json_schema",
            name: EXTRACTION_SCHEMA_NAME,
            strict: true,
            schema: EXTRACTION_JSON_SCHEMA as unknown as Record<string, unknown>,
          },
        },
      });
      console.log("/v1/responses structured output OK:", res.status);
    } catch (err) {
      console.warn("/v1/responses probe failed:", err instanceof Error ? err.message : err);
    }
  }
}

main().catch((err) => {
  console.error("Discovery failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
