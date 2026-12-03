# Hesabam Architecture

## 1. Architectural Style & Module Boundaries

Hesabam V1 is structured as a **Modular Monolith** inside a single Next.js App Router codebase. Domain logic lives in `src/modules/*`, leaving Route Handlers (`src/app/api/*`) and React components (`src/components/*`) thin.

### Dependency Direction

```text
UI Components / Next.js Route Handlers
                ↓
      Application Services (src/modules/*/*.service.ts)
                ↓
   Domain Rules & Zod Validation (validation.ts, account-matching.ts, debt-matching.ts)
                ↓
  Mongoose Models & External Gateways (MongoDB, AvalAI, SMS Adapter)
```

### Directory Map

- `src/app/(auth)/`: Public login and registration pages (`/login`, `/register`).
- `src/app/(dashboard)/`: Authenticated App Router pages (`/`, `/transactions`, `/accounts`, `/debts`, `/settings`). Server Components verify the session via `getAuthenticatedUser()` and load initial data directly from services.
- `src/app/api/`: Thin HTTP Route Handlers wrapped with `withApiHandler` (`src/lib/api-handler.ts`) for uniform JSON envelopes (`{ ok: true, data }` / `{ ok: false, error }`), CSRF `Origin` validation, and sanitized error responses.
- `src/components/`: UI primitives (`src/components/ui/primitives.tsx`) and feature client components (`src/components/shared/*`).
- `src/hooks/use-voice-recorder.ts`: Browser `MediaRecorder` lifecycle hook with cross-platform MIME probing (`audio/webm;codecs=opus`, `audio/webm`, `audio/mp4`, `audio/ogg;codecs=opus`).
- `src/modules/auth/`: `UserModel`, `scrypt` password hashing, `jose` HTTP-only JWT session management, and profile/notification settings.
- `src/modules/accounts/`: `AccountModel`, Persian text normalization, spoken alias matching (`account-matching.ts`), and account CRUD.
- `src/modules/transactions/`: `TransactionModel`, `IdempotencyModel`, two-level Zod schemas (`validation.ts`), and atomic batch confirmation/editing/deletion.
- `src/modules/debts/`: `DebtModel`, directional obligation tracking, unambiguous debt matching (`debt-matching.ts`), and due-date reminders.
- `src/modules/ai/`:
  - `speech/audio-validation.ts`: Size (`100B`–`10MB`), duration, MIME/extension, and container magic-byte checks.
  - `speech/stt.service.ts`: AvalAI `POST /v1/audio/transcriptions` client wrapper.
  - `extraction/prompt.ts` & `schema.ts`: Versioned Persian system prompt (`1.0.0`) and strict JSON Schema.
  - `extraction/extraction.service.ts`: AvalAI `/v1/responses` and `/v1/chat/completions` client wrapper.
  - `voice.service.ts`: Pipeline coordinator (`processVoiceToDrafts`, `extractFromTranscript`).
- `src/modules/reports/`: Deterministic ledger aggregation (`summary.service.ts`), Wednesday weekly report job (`weekly-report.service.ts`), `WeeklyReportModel`, and `sms.adapter.ts`.

---

## 2. AI Processing Pipeline

```text
Browser Audio (MediaRecorder / File)
        ↓
Audio Validation (size, duration, MIME/ext, magic bytes)
        ↓
AvalAI Speech-to-Text (/v1/audio/transcriptions, language="fa")
        ↓
Persian Transcript (not persisted permanently)
        ↓
AvalAI Financial Extraction (/v1/responses or /v1/chat/completions)
        ↓
Zod Level A Structural Validation (ExtractionResponseSchema)
        ↓
Deterministic Account & Debt Enrichment (enrichDraftTransaction)
        ↓
Editable UI Preview (temporary client state)
        ↓
Explicit User Confirmation -> Zod Level B Validation -> MongoDB ACID Batch
```

Key design invariants:
- The LLM has **no database tools**, cannot invent database IDs, and cannot persist transactions.
- Raw audio is **never saved to disk or MongoDB**.
- If extraction fails or a user edits a word in the transcript, `POST /api/voice/extract` re-runs extraction without repeating the Speech-to-Text API call.
- Non-sensitive operational metrics (model IDs, latencies, audio byte size, token counts) are returned without logging raw financial transcripts, raw audio, or credentials.

---

## 3. Financial Domain Semantics & Anti-Double-Counting Rules

All monetary values are stored as **positive safe integers in Iranian Tomans** (`currency: "TOMAN"`). Floating-point money is rejected at both Zod layers and Mongoose validators.

| Type | Cash Movement | Ordinary Income / Expense | Debt / Receivable Effect | Required Accounts |
| --- | --- | --- | --- | --- |
| `income` | `+` to destination | `+` ordinaryIncome | None | `destinationAccountId` |
| `expense` | `−` from source | `+` ordinaryExpense | None | `sourceAccountId` |
| `borrowed` | `+` to destination | **0** (not income) | Creates `owed_by_me` (`open`) | `destinationAccountId` |
| `lent` | `−` from source | **0** (not expense) | Creates `owed_to_me` (`open`) | `sourceAccountId` |
| `debt_repayment` | `−` from source | **0** (not expense) | Decrements `owed_by_me.remainingAmount` | `sourceAccountId` + `relatedDebtId` |
| `receivable_repayment` | `+` to destination | **0** (not income) | Decrements `owed_to_me.remainingAmount` | `destinationAccountId` + `relatedDebtId` |
| `transfer` | `−` source, `+` destination | **0** | None | Distinct `sourceAccountId` & `destinationAccountId` |
| `debt_created` | None | **0** | Creates `owed_by_me` (`open`) | None |
| `receivable_created` | None | **0** | Creates `owed_to_me` (`open`) | None |
| `unknown` | Draft-only | — | — | Blocked from persistence |

---

## 4. Database Collections & Indexes

| Collection | Model File | Key Indexes | Purpose |
| --- | --- | --- | --- |
| `users` | `user.model.ts` | `{ email: 1 }` unique | Identity, hashed credentials, weekly report preferences |
| `accounts` | `account.model.ts` | `{ userId: 1, normalizedName: 1 }` unique; `{ userId: 1, isArchived: 1 }` | User-defined bank/card/cash accounts & spoken aliases |
| `transactions` | `transaction.model.ts` | `{ userId: 1, occurredAt: -1, createdAt: -1 }`; `{ userId: 1, batchId: 1 }`; `{ userId: 1, relatedDebtId: 1 }` | Confirmed Toman financial ledger |
| `debts` | `debt.model.ts` | `{ userId: 1, direction: 1, status: 1, dueDate: 1 }` | Open, partial, and settled debts & receivables |
| `idempotencyrecords` | `idempotency.model.ts` | `{ userId: 1, key: 1 }` unique | Prevents duplicate batch persistence (`409` on payload hash mismatch) |
| `weeklyreports` | `report.model.ts` | `{ userId: 1, periodKey: 1, reportType: 1 }` unique | Audit log & duplicate delivery lock for Wednesday reports |

### Consistency Guarantees

1. **Idempotent Confirmation**: `confirmTransactionBatch` hashes the canonical transaction payload (SHA-256). Re-submitting the same `idempotencyKey` with the same payload replays the stored batch (`replayed: true`); reusing the key with a different payload throws `ConflictError` (`409`).
2. **Atomic Multi-Document Writes**: `confirmTransactionBatch`, `updateUserTransaction`, and `deleteUserTransaction` run inside `runInTransaction` so creating/updating/deleting transactions and adjusting `Debt.remainingAmount` commit or roll back together.
3. **Repayment Integrity**: Overpayments (`amount > remainingAmount`) are rejected. Deleting a repayment restores `remainingAmount` and recalculates `status` (`open` / `partial`). Deleting a loan origination transaction is blocked with `409 Conflict` if repayments already exist against its debt.
4. **Derived Account Balances**: Balances are calculated deterministically from `openingBalance + netChange`. When `openingBalance` is `null`, the application displays net cash flow and explicitly reports the actual balance as unknown.

---

## 5. Security & Scheduling Architecture

- **Authentication**: Password verification uses `crypto.scrypt` + `crypto.timingSafeEqual`. Sessions are HS256 JWTs (`jose`) stored in `httpOnly`, `sameSite: "lax"`, `secure` (in production) cookies (`hesabam_session`).
- **Authorization**: Every query and mutation filters by `userId: new Types.ObjectId(session.userId)`. Cross-user account references are rejected with `AuthorizationError` (`403`).
- **Wednesday Scheduling**: `getWednesdayReportPeriod()` computes the 7-day period ending on the active Wednesday in `Asia/Tehran`. An external scheduler triggers `POST /api/internal/reports/weekly` using `Authorization: Bearer <CRON_SECRET>` (validated via `crypto.timingSafeEqual`).

---

## 6. Key Architectural Decisions & Extension Points

- **Modular Monolith over Microservices**: Keeps deployment to one Next.js server + MongoDB with zero distributed messaging overhead, while `src/modules/ai/` communicates through `SttProvider` and `ExtractionProvider` interfaces so AI processing can later move to an independent worker or service without altering financial domain rules.
- **Custom `jose` + `scrypt` Auth over Beta Dependencies**: Avoids beta framework auth packages while maintaining standard HTTP-only signed JWT sessions and easy migration.
- **Derived Balances over Cached Balances**: Prevents balance drift bugs in V1; a periodic snapshot table can be introduced later if transaction volume per user grows into tens of thousands.
