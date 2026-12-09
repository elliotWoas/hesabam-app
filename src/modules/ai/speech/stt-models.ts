export const DEFAULT_STT_MODEL = "scribe_v2";

export const DEVELOPMENT_STT_MODELS = [
  DEFAULT_STT_MODEL,
  "scribe_v1",
  "gpt-transcribe",
  "gpt-4o-transcribe-diarize",
  "groq.whisper-large-v3",
  "groq.whisper-large-v3-turbo",
  "gpt-4o-transcribe",
  "gpt-4o-mini-transcribe",
  "whisper-1",
] as const;
