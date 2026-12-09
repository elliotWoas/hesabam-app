import { randomUUID } from "node:crypto";
import { AppError } from "@/lib/errors";

export async function traceVoiceRequest<T>(
  operation: "parse" | "extract",
  run: (measure: VoiceTrace) => Promise<T>
): Promise<T> {
  const prefix = process.env.NODE_ENV === "development"
    ? `[voice ${operation} ${randomUUID().slice(0, 8)}]`
    : null;

  const measure: VoiceTrace = async (stage, work, details = "") => {
    if (!prefix) return work();

    const started = performance.now();
    const seconds = () => `${((performance.now() - started) / 1000).toFixed(2)}s`;
    const context = details ? ` ${details}` : "";
    console.info(`${prefix} ${stage} start${context}`);
    try {
      const result = await work();
      console.info(`${prefix} ${stage} done ${seconds()}`);
      return result;
    } catch (error) {
      const code = error instanceof AppError ? error.code : "INTERNAL_ERROR";
      console.warn(`${prefix} ${stage} failed ${seconds()} code=${code}`);
      throw error;
    }
  };

  return measure("total", () => run(measure));
}

export type VoiceTrace = <T>(stage: string, work: () => Promise<T>, details?: string) => Promise<T>;

export const runVoiceStep: VoiceTrace = (_stage, work) => work();
