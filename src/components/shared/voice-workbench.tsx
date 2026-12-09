"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  Mic,
  Plus,
  RefreshCw,
  Square,
  Trash2,
  Upload,
} from "lucide-react";
import { DraftCard } from "@/components/shared/draft-card";
import { Button, Card } from "@/components/ui/primitives";
import { useVoiceRecorder } from "@/hooks/use-voice-recorder";
import { toPersianDigits } from "@/lib/persian";
import type { AccountDto } from "@/modules/accounts/account.service";
import { DEVELOPMENT_STT_MODELS } from "@/modules/ai/speech/stt-models";
import type { DebtDto } from "@/modules/debts/debt.service";
import type {
  EnrichedTransactionDraft,
  VoiceParseResult,
} from "@/types/finance";

type PipelineUiState =
  | "idle"
  | "recording"
  | "audio_ready"
  | "uploading"
  | "analyzing"
  | "review"
  | "confirming"
  | "error";

type SttRun = Pick<VoiceParseResult["metrics"], "sttModel" | "sttLatencyMs">;
type TranscribedAudio = SttRun & { transcript: string };

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return toPersianDigits(
    `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
  );
}

export function VoiceWorkbench({
  initialAccounts,
  initialDebts,
  defaultDate,
  maxDurationSeconds,
  developmentSttModel,
}: {
  initialAccounts: AccountDto[];
  initialDebts: DebtDto[];
  defaultDate: string;
  maxDurationSeconds: number;
  developmentSttModel: string | null;
}) {
  const router = useRouter();
  const recorder = useVoiceRecorder(maxDurationSeconds);

  const [accounts, setAccounts] = useState<AccountDto[]>(initialAccounts);
  const [pipelineState, setPipelineState] = useState<PipelineUiState>("idle");
  const [pipelineError, setPipelineError] = useState<string | null>(null);
  const [transcript, setTranscript] = useState<string>("");
  const [showTranscript, setShowTranscript] = useState(false);
  const [drafts, setDrafts] = useState<EnrichedTransactionDraft[]>([]);
  const [questions, setQuestions] = useState<string[]>([]);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() =>
    crypto.randomUUID()
  );
  const [confirmMessage, setConfirmMessage] = useState<string | null>(null);
  const [sttModel, setSttModel] = useState("");
  const [lastSttRun, setLastSttRun] = useState<SttRun | null>(null);
  const [pendingTranscription, setPendingTranscription] = useState<TranscribedAudio | null>(null);

  const effectiveState: PipelineUiState =
    recorder.status === "recording"
      ? "recording"
      : pipelineState === "uploading" ||
          pipelineState === "analyzing" ||
          pipelineState === "review" ||
          pipelineState === "confirming"
        ? pipelineState
        : recorder.status === "ready"
          ? "audio_ready"
          : recorder.status === "error" || pipelineState === "error"
            ? "error"
            : "idle";

  async function handleAnalyzeAudio() {
    if (!recorder.audioFile) return;
    const failureState = pipelineState === "review" ? "review" : "error";
    setPipelineError(null);
    setPendingTranscription(null);
    setConfirmMessage(null);
    setPipelineState("uploading");

    try {
      const form = new FormData();
      form.append("audio", recorder.audioFile);
      if (developmentSttModel && sttModel) {
        form.append("sttModel", sttModel);
      }
      if (recorder.durationSeconds > 0) {
        form.append("durationSeconds", String(recorder.durationSeconds));
      }

      setPipelineState("analyzing");
      const res = await fetch("/api/voice/parse", {
        method: "POST",
        body: form,
      });

      const json = (await res.json()) as {
        ok: boolean;
        data?: VoiceParseResult;
        error?: {
          message: string;
          details?: { transcribedAudio?: TranscribedAudio };
        };
      };

      if (!res.ok || !json.ok || !json.data) {
        setPendingTranscription(json.error?.details?.transcribedAudio ?? null);
        setPipelineState(failureState);
        setPipelineError(
          json.error?.message ?? "در پردازش صوت مشکلی پیش آمد."
        );
        return;
      }

      setTranscript(json.data.transcript);
      if (developmentSttModel) {
        setLastSttRun(json.data.metrics);
        setShowTranscript(true);
      }
      setDrafts(json.data.drafts);
      setQuestions(json.data.questions);
      setIdempotencyKey(crypto.randomUUID());
      setPipelineState("review");
    } catch {
      setPipelineState(failureState);
      setPipelineError("ارتباط با سرور برقرار نشد. لطفاً دوباره تلاش کنید.");
    }
  }

  async function handleReExtractFromTranscript(audio?: TranscribedAudio) {
    const text = audio?.transcript ?? transcript;
    if (!text.trim()) return;
    const failureState = pipelineState === "review" ? "review" : "error";
    setPipelineError(null);
    setConfirmMessage(null);
    setPipelineState("analyzing");

    try {
      const res = await fetch("/api/voice/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transcript: text }),
      });

      const json = (await res.json()) as {
        ok: boolean;
        data?: VoiceParseResult;
        error?: { message: string };
      };

      if (!res.ok || !json.ok || !json.data) {
        setPipelineState(failureState);
        setPipelineError(
          json.error?.message ?? "در تحلیل مجدد متن مشکلی پیش آمد."
        );
        return;
      }

      setTranscript(json.data.transcript);
      setPendingTranscription(null);
      if (audio && developmentSttModel) {
        setLastSttRun(audio);
        setShowTranscript(true);
      }
      setDrafts(json.data.drafts);
      setQuestions(json.data.questions);
      setIdempotencyKey(crypto.randomUUID());
      setPipelineState("review");
    } catch {
      setPipelineState(failureState);
      setPipelineError("ارتباط با سرور برقرار نشد.");
    }
  }

  async function handleQuickCreateAccount(
    suggestedName: string
  ): Promise<AccountDto | null> {
    try {
      const res = await fetch("/api/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: suggestedName,
          type: "bank",
        }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        data?: { account: AccountDto };
        error?: { message: string };
      };
      if (!res.ok || !json.ok || !json.data) {
        setPipelineError(json.error?.message ?? "ساخت حساب انجام نشد.");
        return null;
      }
      const created = json.data.account;
      setAccounts((prev) => [...prev, created]);
      return created;
    } catch {
      setPipelineError("خطا در ساخت حساب جدید.");
      return null;
    }
  }

  function handleAddEmptyDraft() {
    const newDraft: EnrichedTransactionDraft = {
      draftId: `manual-${Date.now()}`,
      type: "expense",
      amount: null,
      sourceAccount: null,
      destinationAccount: null,
      category: null,
      description: "",
      counterparty: null,
      occurredAt: defaultDate,
      dueDate: null,
      relatedDebtReference: null,
      sourceText: "",
      issues: [],
      sourceAccountId: accounts[0]?.id ?? null,
      sourceAccountMatches: [],
      destinationAccountId: null,
      destinationAccountMatches: [],
      relatedDebtId: null,
      debtMatches: [],
      validationIssues: ["مبلغ و شرح تراکنش را وارد کنید."],
      readyToConfirm: false,
    };
    setDrafts((prev) => [...prev, newDraft]);
    setIdempotencyKey(crypto.randomUUID());
  }

  async function handleConfirmBatch() {
    if (drafts.length === 0) return;
    if (drafts.some((d) => !d.readyToConfirm)) {
      setPipelineError("لطفاً موارد دارای هشدار را قبل از ثبت نهایی تکمیل کنید.");
      return;
    }

    setPipelineError(null);
    setPipelineState("confirming");

    try {
      const payload = {
        idempotencyKey,
        transactions: drafts.map((d) => ({
          type: d.type,
          amount: d.amount,
          sourceAccountId: d.sourceAccountId,
          destinationAccountId: d.destinationAccountId,
          category: d.category,
          description: d.description,
          counterparty: d.counterparty,
          occurredAt: d.occurredAt ?? defaultDate,
          dueDate: d.dueDate,
          relatedDebtId: d.relatedDebtId,
        })),
      };

      const res = await fetch("/api/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = (await res.json()) as {
        ok: boolean;
        data?: { transactions: unknown[]; replayed: boolean };
        error?: { message: string };
      };

      if (!res.ok || !json.ok || !json.data) {
        setPipelineState("review");
        setPipelineError(
          json.error?.message ?? "ثبت نهایی تراکنش‌ها انجام نشد."
        );
        return;
      }

      const count = json.data.transactions.length;
      setConfirmMessage(
        `${toPersianDigits(count)} تراکنش با موفقیت ثبت شد.`
      );
      setDrafts([]);
      setQuestions([]);
      setTranscript("");
      setLastSttRun(null);
      setPendingTranscription(null);
      recorder.resetRecording();
      setPipelineState("idle");
      router.refresh();
    } catch {
      setPipelineState("review");
      setPipelineError(
        "خطای شبکه هنگام ثبت نهایی. می‌توانید دوباره دکمه تأیید را بزنید؛ تراکنش تکراری ثبت نخواهد شد."
      );
    }
  }

  function handleResetAll() {
    recorder.resetRecording();
    setPipelineState("idle");
    setPipelineError(null);
    setConfirmMessage(null);
    setTranscript("");
    setLastSttRun(null);
    setPendingTranscription(null);
    setDrafts([]);
    setQuestions([]);
    setIdempotencyKey(crypto.randomUUID());
  }

  return (
    <Card className="p-5">
      <div className="flex flex-col items-center text-center">
        <h1 className="text-lg font-bold text-stone-900">ثبت صوتی تراکنش</h1>
        <p className="mt-1 max-w-md text-xs text-stone-500">
          طبیعی صحبت کنید؛ مثلاً: «سیصد هزار تومن از مهر بستنی خریدم و علی دو میلیون بهم قرض داد»
        </p>

        {developmentSttModel && (
          <div className="mt-4 w-full max-w-md space-y-2 text-right">
            <label className="block space-y-1 text-xs font-medium text-stone-700">
              <span>مدل تبدیل گفتار (توسعه)</span>
              <select
                dir="ltr"
                value={sttModel}
                onChange={(event) => setSttModel(event.target.value)}
                disabled={
                  effectiveState === "recording" ||
                  effectiveState === "uploading" ||
                  effectiveState === "analyzing" ||
                  effectiveState === "confirming"
                }
                className="min-h-11 w-full rounded-xl border border-stone-200 bg-white px-3 text-sm text-stone-900 focus-visible:outline-2 focus-visible:outline-teal-700 disabled:opacity-50"
              >
                <option value="">{developmentSttModel} (پیش‌فرض)</option>
                {DEVELOPMENT_STT_MODELS.filter((model) => model !== developmentSttModel).map(
                  (model) => <option key={model} value={model}>{model}</option>
                )}
                <option disabled>gemini-decision-1 (مدل تصمیم‌گیری)</option>
              </select>
            </label>
            {effectiveState === "review" && recorder.audioFile && (
              <Button size="sm" variant="secondary" onClick={handleAnalyzeAudio}>
                <RefreshCw className="h-4 w-4" />
                تحلیل دوبارهٔ همین صدا
              </Button>
            )}
          </div>
        )}

        {/* Idle & Recording primary mic trigger */}
        {(effectiveState === "idle" || effectiveState === "error") && (
          <div className="mt-6 flex flex-col items-center gap-4">
            <button
              type="button"
              onClick={recorder.startRecording}
              aria-label="شروع ضبط صدا"
              className="flex h-20 w-20 items-center justify-center rounded-full bg-teal-700 text-white shadow-sm transition-transform hover:scale-105 hover:bg-teal-800 active:scale-95"
            >
              <Mic className="h-8 w-8" />
            </button>
            <span className="text-xs font-medium text-stone-600">
              برای شروع ضبط لمس کنید
            </span>

            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs font-medium text-stone-700 hover:bg-stone-100">
              <Upload className="h-3.5 w-3.5" />
              <span>یا بارگذاری فایل صوتی</span>
              <input
                type="file"
                accept="audio/*"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    setPipelineError(null);
                    setConfirmMessage(null);
                    setPipelineState("idle");
                    recorder.setExternalAudioFile(file);
                  }
                }}
              />
            </label>
          </div>
        )}

        {effectiveState === "recording" && (
          <div className="mt-6 flex flex-col items-center gap-3">
            <div className="relative flex items-center justify-center">
              <span className="animate-pulse-ring absolute h-20 w-20 rounded-full bg-rose-400/40" />
              <button
                type="button"
                onClick={recorder.stopRecording}
                aria-label="توقف ضبط صدا"
                className="relative flex h-20 w-20 items-center justify-center rounded-full bg-rose-600 text-white shadow-sm transition-transform hover:bg-rose-700 active:scale-95"
              >
                <Square className="h-7 w-7 fill-current" />
              </button>
            </div>
            <p className="tabular-nums-fa text-sm font-bold text-rose-700">
              در حال ضبط... {formatTimer(recorder.durationSeconds)} /{" "}
              {formatTimer(maxDurationSeconds)}
            </p>
            <p className="text-xs text-stone-500">برای توقف دوباره لمس کنید</p>
          </div>
        )}

        {effectiveState === "audio_ready" && recorder.audioUrl && (
          <div className="mt-5 w-full max-w-md space-y-3 rounded-2xl border border-stone-200 bg-stone-50 p-4">
            <p className="text-xs font-medium text-stone-700">
              صدا آماده ارسال است
            </p>
            <audio controls src={recorder.audioUrl} className="w-full" />
            <div className="flex items-center justify-center gap-2 pt-1">
              <Button onClick={handleAnalyzeAudio} className="flex-1">
                تحلیل و استخراج تراکنش‌ها
              </Button>
              <Button
                variant="secondary"
                aria-label="حذف فایل ضبط‌شده"
                onClick={handleResetAll}
              >
                <Trash2 className="h-4 w-4 text-stone-600" />
              </Button>
            </div>
          </div>
        )}

        {(effectiveState === "uploading" || effectiveState === "analyzing") && (
          <div
            role="status"
            className="mt-6 flex flex-col items-center gap-2.5 py-4"
          >
            <Loader2 className="h-8 w-8 animate-spin text-teal-700" />
            <p className="text-sm font-medium text-stone-800">
              {effectiveState === "uploading"
                ? "در حال ارسال فایل صوتی..."
                : "در حال تبدیل گفتار به متن و تحلیل مالی..."}
            </p>
            <p className="text-xs text-stone-500">
              این مرحله چند ثانیه زمان می‌برد
            </p>
          </div>
        )}

        {(recorder.errorMessage || pipelineError) && (
          <div
            role="alert"
            className="mt-4 w-full max-w-lg rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-right text-xs text-rose-800"
          >
            <p>{recorder.errorMessage || pipelineError}</p>
            {pendingTranscription && (
              <textarea
                aria-label="متن پیاده‌شده برای تلاش دوباره"
                rows={2}
                value={pendingTranscription.transcript}
                onChange={(event) => setPendingTranscription({
                  ...pendingTranscription,
                  transcript: event.target.value,
                })}
                className="mt-2 w-full rounded-lg border border-stone-200 bg-white p-2 text-stone-800"
              />
            )}
            {(pendingTranscription?.transcript ?? transcript).trim() && (
              <Button
                size="sm"
                variant="secondary"
                className="mt-2"
                onClick={() => handleReExtractFromTranscript(pendingTranscription ?? undefined)}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>تحلیل مجدد متن بدون ضبط دوباره</span>
              </Button>
            )}
          </div>
        )}

        {confirmMessage && (
          <div
            role="status"
            className="mt-4 flex w-full max-w-lg items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{confirmMessage}</span>
          </div>
        )}
      </div>

      {/* Review & Edit Stage */}
      {(effectiveState === "review" || effectiveState === "confirming") && (
        <div className="mt-6 space-y-4 border-t border-stone-200 pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-stone-900">
                پیش‌نمایش تراکنش‌ها ({toPersianDigits(drafts.length)} مورد)
              </h2>
              <p className="text-xs text-stone-500">
                قبل از ثبت نهایی، مبالغ و حساب‌ها را بررسی یا ویرایش کنید.
              </p>
              {lastSttRun && (
                <p className="mt-1 text-xs text-stone-500">
                  مدل نتیجه <bdi>{lastSttRun.sttModel}</bdi> ·{" "}
                  {toPersianDigits(lastSttRun.sttLatencyMs)} میلی‌ثانیه
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowTranscript((v) => !v)}
              className="inline-flex items-center gap-1 rounded-xl border border-stone-200 px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
            >
              <span>متن پیاده‌شده</span>
              {showTranscript ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          </div>

          {showTranscript && (
            <div className="space-y-2 rounded-xl border border-stone-200 bg-stone-50 p-3">
              <textarea
                rows={2}
                value={transcript}
                onChange={(e) => setTranscript(e.target.value)}
                className="w-full rounded-lg border border-stone-200 bg-white p-2.5 text-xs text-stone-800 focus:border-teal-600 focus:outline-none"
              />
              <div className="flex justify-end">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => handleReExtractFromTranscript()}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>تحلیل مجدد از روی متن</span>
                </Button>
              </div>
            </div>
          )}

          {questions.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <p className="font-semibold">نیازمند شفاف‌سازی:</p>
              <ul className="mt-1 list-inside list-disc space-y-0.5">
                {questions.map((q, idx) => (
                  <li key={idx}>{q}</li>
                ))}
              </ul>
            </div>
          )}

          {drafts.length === 0 ? (
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 text-center text-xs text-stone-600">
              تراکنش مالی در این پیام شناسایی نشد. می‌توانید دستی موردی اضافه کنید یا پیام دیگری ضبط کنید.
            </div>
          ) : (
            <div className="space-y-3">
              {drafts.map((draft, index) => (
                <DraftCard
                  key={draft.draftId}
                  draft={draft}
                  accounts={accounts}
                  debts={initialDebts}
                  defaultDate={defaultDate}
                  onQuickCreateAccount={handleQuickCreateAccount}
                  onChange={(updated) => {
                    setDrafts((prev) =>
                      prev.map((item, i) => (i === index ? updated : item))
                    );
                    setIdempotencyKey(crypto.randomUUID());
                  }}
                  onRemove={() => {
                    setDrafts((prev) => prev.filter((_, i) => i !== index));
                    setIdempotencyKey(crypto.randomUUID());
                  }}
                />
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={handleAddEmptyDraft}
              >
                <Plus className="h-4 w-4" />
                <span>افزودن مورد جدید</span>
              </Button>
              <Button size="sm" variant="ghost" onClick={handleResetAll}>
                انصراف
              </Button>
            </div>

            <Button
              size="lg"
              disabled={
                drafts.length === 0 ||
                effectiveState === "confirming" ||
                drafts.some((d) => !d.readyToConfirm)
              }
              onClick={handleConfirmBatch}
            >
              {effectiveState === "confirming"
                ? "در حال ثبت..."
                : "تأیید و ثبت نهایی"}
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
