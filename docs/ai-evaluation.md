# AvalAI Model Evaluation & Verification

**Documentation & Pricing Verification Date:** `2026-12-03`  
**AvalAI Base URL:** `https://api.avalai.ir/v1`

---

## 1. Verified AvalAI Models, Endpoints & Pricing

All model identifiers, supported endpoints, and USD rates below were verified against AvalAI's official documentation on `2026-12-03` (`docs.avalai.org/en/pricing`, `docs.avalai.org/en/guides/speech-to-text`, `docs.avalai.org/en/guides/structured-outputs`, and `docs.avalai.org/en/models/*`).

### Model A — Speech-to-Text (`POST /v1/audio/transcriptions`)

| Model ID | Provider Route | Verified AvalAI Rate | Capabilities & Notes |
| --- | --- | --- | --- |
| `groq.whisper-large-v3-turbo` | Groq / Whisper | `$0.00001111 / sec` (`~$0.00067 / min`) | Lowest cost and low latency; supports `language: "fa"` and short Persian glossary `prompt`. |
| `groq.whisper-large-v3` | Groq / Whisper | `$0.000031 / sec` (`~$0.00186 / min`) | Higher-capacity Whisper route to evaluate if `turbo` struggles on noisy audio. |
| `gpt-4o-mini-transcribe` | OpenAI | `$0.00005 / sec` (`~$0.003 / min`) | Supports `language`, `prompt`, and `json`/`text` output. |
| **`scribe_v2`** *(default)* | ElevenLabs | `$0.000062 / sec` (`~$0.00372 / min`) | Supported on `/v1/audio/transcriptions`; the adapter uses the provider's language detection. |
| `gpt-transcribe` | OpenAI | `$0.000075 / sec` (`~$0.0045 / min`) | Higher-cost OpenAI transcription option. |
| `whisper-1` | OpenAI | `$0.0001 / sec` (`~$0.006 / min`) | Broad legacy Whisper fallback. |

*Checked and not present in AvalAI's pricing catalog on `2026-12-03`:* `scribe_v3`.

### Model B — Financial Information Extraction

| Model ID | Verified AvalAI Endpoints | Input / 1M | Output / 1M | Configuration & Notes |
| --- | --- | --- | --- | --- |
| **`gpt-5-nano`** *(V1 default)* | `/v1/chat/completions`, `/v1/responses` | `$0.05` | `$0.40` | Lowest cost model verified to support `/v1/responses` (`text.format: json_schema`). |
| `gemini-2.5-flash-lite` | `/v1/chat/completions`, `/v1/completions` | `$0.10` | `$0.40` | Requires `AVALAI_EXTRACTION_ENDPOINT=chat_completions`. |
| `deepseek-flash` | `/v1/chat/completions` | `$0.15` | `$0.60` | Requires `AVALAI_EXTRACTION_ENDPOINT=chat_completions`. |
| `gpt-4o-mini` | Chat Completions | `$0.15` | `$0.60` | Requires `AVALAI_EXTRACTION_ENDPOINT=chat_completions`. |
| `gpt-5-mini` | `/v1/chat/completions`, `/v1/responses` | `$0.25` | `$2.00` | Upgrade candidate if `gpt-5-nano` misses complex multi-event Persian transcripts. |

> **Cost Note:** Provider pricing, minimum billing rules, and USD-to-Toman conversion rates are governed by AvalAI's billing system. Treat any local token/duration-based estimates purely as rough operational telemetry, not authoritative billing.

---

## 2. Selection Rationale

1. **Two-Model Separation**: Separating STT (`/v1/audio/transcriptions`) from structured JSON extraction (`/v1/responses` or `/v1/chat/completions`) keeps each stage inspectable, allows retrying extraction on a corrected transcript without re-transcribing audio (`/api/voice/extract`), and lets either model be swapped via `.env` without touching domain or UI code.
2. **Default Choices**:
   - `scribe_v2` is the project default. Use the development voice workbench to compare transcription quality and latency with the same recording.
   - `gpt-5-nano` minimizes token cost (`$0.05` input / `$0.40` output per 1M tokens) and supports AvalAI's recommended `/v1/responses` `json_schema` strict structured outputs.
3. **Zero Unnecessary AI Calls**: Totals, account balances, account alias matching, debt matching, and weekly reports are 100% deterministic in TypeScript/MongoDB.

---

## 3. Evaluation Dataset & Benchmark Harness

The evaluation dataset in [tests/fixtures/persian-eval-cases.ts](../tests/fixtures/persian-eval-cases.ts) contains **52 representative Persian financial transcripts** covering:

- Mandatory Acceptance Cases A–F and I (ordinary expense, borrowed money vs income, internal transfer, partial debt repayment, ambiguous `"پنج تومن"`, 3-event compound sentence, non-financial greeting)
- Ordinary income, cash expenses, lending, receivable repayments, debt/receivable creation without cash movement
- Explicit Rial-to-Toman conversion (`۴ میلیون ریال -> 400,000 تومان`)
- Self-interruptions and mid-sentence amount corrections
- Ambiguous multipliers (`"دو تا دادم سوپرمارکت"`)
- Colloquial expense amounts (`۲ تومن → ۲٬۰۰۰٬۰۰۰ تومان`, `سیصد تومن → ۳۰۰٬۰۰۰ تومان`)

### Running Model Discovery & Live Evaluation

Once `AVALAI_API_KEY` is configured in `.env.local` or the shell environment:

1. Discover live model IDs and probe structured output support:

   ```bash
   npm run avalai:discover -- --probe
   ```

2. Run the extraction benchmark (`EVAL_LIMIT=10` can be set for a quick smoke run):

   ```bash
   npm run avalai:eval
   ```

   Measured metrics reported by `scripts/eval-extraction.ts`:
   - JSON / Zod Level-A validation pass rate
   - Transaction count exact match
   - Transaction type accuracy
   - Monetary amount exact-match accuracy (integer Tomans)
   - Average extraction latency (ms)

---

## 4. Current Verification Status

| Scope | Status | Evidence |
| --- | --- | --- |
| Offline pipeline, audio validation, Zod Level A/B, account/debt matching | **Verified** | `tests/unit/voice-pipeline.test.ts`, `tests/unit/validation.test.ts`, `tests/unit/account-matching.test.ts` |
| End-to-end persistence, idempotency, anti-double-counting, auth guards | **Verified** | `tests/integration/finance-domain.test.ts`, `tests/integration/api-auth-guards.test.ts`, `tests/integration/weekly-reports.test.ts`, `tests/e2e/hesabam.spec.ts` |
| Live AvalAI STT & Extraction accuracy / latency | **Full evaluation pending** | A short synthetic recording can verify connectivity. Use representative Persian recordings and the extraction benchmark to assess quality. |
