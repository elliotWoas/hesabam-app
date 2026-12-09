# حسابم (Hesabam)

**Hesabam (حسابم)** is an AI-powered, voice-first Persian financial notebook built as a minimal, production-oriented Next.js modular monolith. Users speak naturally in Persian about everyday spending, income, transfers, and loans; AvalAI transcribes the speech and extracts structured financial drafts; and the user reviews, edits, and explicitly confirms transactions before persistence in MongoDB.

> **Philosophy:** Minimal Product. Scalable Architecture. Maximum Practical Value.

---

## Core Voice-to-Ledger Workflow

For example, when a user records:

> «امروز سیصد هزار تومن از کارت مهر بستنی خریدم، پونصد هزار تومن از پاسارگاد پول پارکینگ دادم و آقای علی دو میلیون تومن بهم قرض داد و ریخت به حساب مهرم.»

Hesabam produces an editable draft list without requiring accounting terminology:

1. **پرداخت ۳۰۰٬۰۰۰ تومان** از حساب مهر بابت خرید بستنی (`expense`)
2. **پرداخت ۵۰۰٬۰۰۰ تومان** از حساب پاسارگاد بابت هزینه پارکینگ (`expense`)
3. **دریافت ۲٬۰۰۰٬۰۰۰ تومان** قرض از آقای علی در حساب مهر (`borrowed` — increases cash and creates an open debt, without inflating ordinary income)

Nothing is written to MongoDB until the user explicitly confirms the reviewed batch.

---

## Technology Stack

- **Application**: Next.js 16 (App Router), TypeScript (`strict`), React 19, Node.js runtime (`>= 20`)
- **UI**: Tailwind CSS v4, Lucide Icons, `Vazirmatn` font (`next/font/google`), mobile-first Persian RTL layout
- **Database**: MongoDB with Mongoose 8 (multi-document transactions + unique idempotency constraints)
- **Validation**: Zod (Level A untrusted AI draft validation + Level B strict persistence validation)
- **Authentication**: Signed HTTP-only JWT session cookies (`jose`) + Node `crypto.scrypt` password hashing + CSRF `Origin` checks
- **AI Gateway**: AvalAI (`https://api.avalai.ir/v1`) via the official `openai` SDK
- **PWA**: Web App Manifest (`public/manifest.webmanifest`), static-only Service Worker (`public/sw.js`), mobile install guide
- **Testing**: Vitest (`mongodb-memory-server` replica set for integration tests), Playwright for mobile RTL E2E

---

## Prerequisites

- **Node.js**: `>= 20` (developed and tested on `v22.17.1`)
- **npm**: `>= 10` (lockfile committed via `package-lock.json`)
- **MongoDB**: Replica-set-compatible deployment in production (required for multi-document ACID transactions; standalone dev instances fall back cleanly in non-production)
- **AvalAI API Key**: Required for live Speech-to-Text and Financial Extraction (`AVALAI_API_KEY`)

---

## Installation & Environment Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create `.env.local` from `.env.example`:

   ```bash
   cp .env.example .env.local
   ```

3. Configure environment variables:

   | Variable | Required | Default | Purpose |
   | --- | --- | --- | --- |
   | `NODE_ENV` | No | `development` | Runtime mode (`development` / `test` / `production`) |
   | `MONGODB_URI` | Yes (runtime) | — | MongoDB connection string |
   | `AUTH_SECRET` | Yes (runtime) | — | Secret (`>= 32` chars) for signing JWT session cookies |
   | `AUTH_URL` | Recommended | `http://localhost:3000` | Public origin used for CSRF host validation |
   | `AVALAI_API_KEY` | Yes (for AI) | — | Server-only AvalAI API key (never expose via `NEXT_PUBLIC_*`) |
   | `AVALAI_BASE_URL` | No | `https://api.avalai.ir/v1` | AvalAI OpenAI-compatible gateway URL |
   | `AVALAI_STT_MODEL` | No | `scribe_v2` | Default speech-to-text model |
   | `AVALAI_EXTRACTION_MODEL` | No | `gpt-5-nano` | Financial extraction model identifier |
   | `AVALAI_EXTRACTION_ENDPOINT` | No | `responses` | Extraction endpoint (`responses` or `chat_completions`) |
   | `AVALAI_REQUEST_TIMEOUT_MS` | No | `30000` | Upstream AI request timeout in milliseconds (`1000`–`120000`) |
   | `MAX_AUDIO_DURATION_SECONDS` | No | `120` | Maximum voice recording duration (`5`–`600`) |
   | `APP_TIMEZONE` | No | `Asia/Tehran` | Business timezone for relative dates and weekly reports |
   | `CRON_SECRET` | Yes (for cron) | — | Bearer secret (`>= 16` chars) for `POST /api/internal/reports/weekly` |
   | `WEEKLY_REPORT_DAY` | No | `WEDNESDAY` | Target weekly report day |
   | `WEEKLY_REPORT_TIME` | No | `09:00` | Target report time (`HH:MM`) for external scheduler setup |
   | `SMS_PROVIDER` | No | `test` | Delivery adapter (`test`, `webhook`, or `disabled`) |
   | `SMS_API_KEY` | When `webhook` | — | Bearer token for configured SMS webhook gateway |
   | `SMS_SENDER` | No | `Hesabam` | Sender identifier passed to SMS gateway |
   | `SMS_WEBHOOK_URL` | When `webhook` | — | HTTPS endpoint receiving `{ sender, to, message }` JSON payloads |

---

## Commands

| Command | Description |
| --- | --- |
| `npm run dev` | Start Next.js development server |
| `npm run typecheck` | Run strict TypeScript check (`tsc --noEmit`) |
| `npm run lint` | Run ESLint (`eslint .`) |
| `npm test` | Run Vitest unit and MongoDB replica-set integration tests |
| `npm run build` | Build production Next.js bundle |
| `npm run start` | Start built production server |
| `npm run test:e2e` | Start `MongoMemoryReplSet` + `next start` on port `3100` and run Playwright mobile RTL tests |
| `npm run avalai:discover` | List STT/extraction models from AvalAI (requires `AVALAI_API_KEY`; pass `-- --probe` to test structured output) |
| `npm run avalai:eval` | Run the Persian extraction evaluation against live AvalAI (requires `AVALAI_API_KEY`) |

In development, the voice workbench lets you record or upload once and reprocess
the same audio with another supported AvalAI speech-to-text model. The preview
shows the model and transcription latency for the current result.

---

## API Endpoints Overview

All user-facing API endpoints enforce authentication (`hesabam_session` cookie), `Origin` checks on mutations, rate limiting, and `userId` ownership scoping.

| Endpoint | Methods | Purpose |
| --- | --- | --- |
| `/api/health` | `GET` | Lightweight service health check |
| `/api/auth/register`, `/api/auth/login`, `/api/auth/logout` | `POST` | User registration, login, and session cookie clearing |
| `/api/auth/me` | `GET`, `PATCH` | Read and update user profile and weekly Wednesday report settings |
| `/api/voice/parse` | `POST` | Multipart audio upload -> validation -> AvalAI STT -> extraction -> enriched drafts |
| `/api/voice/extract` | `POST` | Re-run extraction on an edited Persian transcript without repeating STT |
| `/api/transactions` | `GET`, `POST` | List filtered transactions; idempotent atomic batch confirmation |
| `/api/transactions/[id]` | `PATCH`, `DELETE` | Edit or delete confirmed transactions while keeping debt balances consistent |
| `/api/accounts`, `/api/accounts/[id]` | `GET`, `POST`, `PATCH` | Manage financial accounts, aliases, opening balances, and archiving |
| `/api/debts`, `/api/debts/[id]` | `GET`, `POST`, `PATCH` | List and manage debts (`owed_by_me`) and receivables (`owed_to_me`) |
| `/api/reports` | `GET` | Deterministic financial summary and weekly report history |
| `/api/internal/reports/weekly` | `POST` | Internal Wednesday report trigger protected by `Authorization: Bearer <CRON_SECRET>` |

---

## Production Deployment Notes

Hesabam V1 is designed for a conventional Node.js deployment (`next build` + `next start`):

1. **HTTPS**: Required in production so browser `MediaRecorder` microphone access, `Secure` session cookies, and the PWA Service Worker operate reliably on mobile browsers.
2. **MongoDB Replica Set**: Required in production so `runInTransaction` executes multi-document ACID transactions across `transactions`, `debts`, and `idempotencyrecords`.
3. **Upload & Timeout Limits**: Ensure any reverse proxy (e.g., Nginx/Caddy) allows at least `12 MB` request bodies (app audio limit is `10 MB`) and `>= 45s` upstream timeouts to cover AvalAI STT + extraction latency.
4. **Weekly Wednesday Scheduler**: Trigger `POST /api/internal/reports/weekly` from an external cron/scheduler every Wednesday at `09:00` `Asia/Tehran` (`05:30 UTC`):

   ```bash
   curl -X POST https://your-domain.example/api/internal/reports/weekly \
     -H "Authorization: Bearer $CRON_SECRET"
   ```

---

## Known Limitations

- **Live AI and SMS evaluation**: Automated tests use deterministic doubles and `TestSmsAdapter`. Use the extraction evaluation and your own Persian recordings to measure live AI quality. SMS delivery requires a configured gateway.
- **Offline Usage**: Voice transcription and LLM extraction require internet connectivity. The Service Worker caches only static assets and intentionally never caches `/api/` or authentication responses.
- **Single-Instance Rate Limiting**: `src/lib/rate-limit.ts` uses an in-memory sliding window suitable for a single Node.js instance; multi-instance horizontal scaling would require moving rate-limit state to a shared store.
