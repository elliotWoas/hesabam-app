import { describe, expect, it } from "vitest";
import { AppError } from "@/lib/errors";
import { processVoiceToDrafts } from "@/modules/ai/voice.service";
import {
  EVAL_ACCOUNTS,
  EVAL_DEBTS,
  PERSIAN_EVAL_CASES,
} from "../fixtures/persian-eval-cases";

function makeFakeWebmFile(): File {
  // Valid EBML WebM magic bytes + padding > 100 bytes
  const buf = new Uint8Array(256);
  buf[0] = 0x1a;
  buf[1] = 0x45;
  buf[2] = 0xdf;
  buf[3] = 0xa3;
  return new File([buf], "voice.webm", { type: "audio/webm" });
}

describe("voice-to-drafts AI pipeline (deterministic test doubles)", () => {
  it("processes Case F (3 distinct financial events in one Persian recording)", async () => {
    const caseF = PERSIAN_EVAL_CASES.find((c) => c.id === "case-F-three-transactions")!;

    const result = await processVoiceToDrafts({
      audioFile: makeFakeWebmFile(),
      reportedDurationSeconds: 12,
      accounts: EVAL_ACCOUNTS,
      debts: EVAL_DEBTS,
      referenceDate: "2026-12-03",
      deps: {
        sttProvider: {
          async transcribe() {
            return {
              text: caseF.transcript,
              model: "mock-stt",
              latencyMs: 50,
            };
          },
        },
        extractionProvider: {
          async extract() {
            return {
              data: caseF.expected,
              model: "mock-llm",
              endpoint: "responses",
              promptVersion: "1.0.0",
              latencyMs: 80,
            };
          },
        },
      },
    });

    expect(result.transcript).toBe(caseF.transcript);
    expect(result.drafts).toHaveLength(3);
    expect(result.needsClarification).toBe(false);

    expect(result.drafts[0]?.type).toBe("expense");
    expect(result.drafts[0]?.amount).toBe(300_000);
    expect(result.drafts[0]?.sourceAccountId).toBe("acc-mehr");
    expect(result.drafts[0]?.readyToConfirm).toBe(true);

    expect(result.drafts[1]?.type).toBe("expense");
    expect(result.drafts[1]?.amount).toBe(500_000);
    expect(result.drafts[1]?.sourceAccountId).toBe("acc-pasargad");
    expect(result.drafts[1]?.readyToConfirm).toBe(true);

    expect(result.drafts[2]?.type).toBe("borrowed");
    expect(result.drafts[2]?.amount).toBe(2_000_000);
    expect(result.drafts[2]?.destinationAccountId).toBe("acc-mehr");
    expect(result.drafts[2]?.counterparty).toBe("علی");
    expect(result.drafts[2]?.readyToConfirm).toBe(true);
  });

  it("matches existing open debt unambiguously for Case D partial repayment", async () => {
    const caseD = PERSIAN_EVAL_CASES.find(
      (c) => c.id === "case-D-partial-debt-repayment"
    )!;

    const result = await processVoiceToDrafts({
      audioFile: makeFakeWebmFile(),
      accounts: EVAL_ACCOUNTS,
      debts: EVAL_DEBTS,
      deps: {
        sttProvider: {
          async transcribe() {
            return { text: caseD.transcript, model: "mock-stt", latencyMs: 20 };
          },
        },
        extractionProvider: {
          async extract() {
            return {
              data: caseD.expected,
              model: "mock-llm",
              endpoint: "responses",
              promptVersion: "1.0.0",
              latencyMs: 30,
            };
          },
        },
      },
    });

    expect(result.drafts).toHaveLength(1);
    expect(result.drafts[0]?.relatedDebtId).toBe("debt-ali-2m");
    expect(result.drafts[0]?.readyToConfirm).toBe(true);
  });

  it("rejects spoofed non-audio files before calling STT", async () => {
    const fakeTxt = new File(["<html>not audio</html>".repeat(10)], "bad.webm", {
      type: "audio/webm",
    });

    let sttCalled = false;
    await expect(
      processVoiceToDrafts({
        audioFile: fakeTxt,
        accounts: EVAL_ACCOUNTS,
        debts: EVAL_DEBTS,
        deps: {
          sttProvider: {
            async transcribe() {
              sttCalled = true;
              return { text: "x", model: "m", latencyMs: 1 };
            },
          },
        },
      })
    ).rejects.toThrow();

    expect(sttCalled).toBe(false);
  });

  it("returns the transcript when extraction times out so it can be retried on its own", async () => {
    const transcript = PERSIAN_EVAL_CASES[0]!.transcript;

    await expect(processVoiceToDrafts({
      audioFile: makeFakeWebmFile(),
      accounts: EVAL_ACCOUNTS,
      debts: EVAL_DEBTS,
      deps: {
        sttProvider: {
          async transcribe() {
            return { text: transcript, model: "mock-stt", latencyMs: 42 };
          },
        },
        extractionProvider: {
          async extract() {
            throw new AppError({
              code: "AI_TIMEOUT",
              message: "Extraction timed out",
              userMessage: "زمان تحلیل به پایان رسید.",
              statusCode: 504,
              retryable: true,
            });
          },
        },
      },
    })).rejects.toMatchObject({
      code: "AI_TIMEOUT",
      statusCode: 504,
      details: { transcribedAudio: { transcript, sttModel: "mock-stt", sttLatencyMs: 42 } },
    });
  });

  it("contains 52 Persian evaluation cases", () => {
    expect(PERSIAN_EVAL_CASES).toHaveLength(52);
  });
});
