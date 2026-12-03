import { AppError } from "@/lib/errors";

export const MAX_AUDIO_BYTES = 10 * 1024 * 1024; // 10 MB (~120s compressed speech is typically 0.5-2 MB)
export const MIN_AUDIO_BYTES = 100;

export const ALLOWED_AUDIO_EXTENSIONS = new Set([
  "webm",
  "mp4",
  "m4a",
  "mp3",
  "mpeg",
  "mpga",
  "wav",
  "ogg",
  "oga",
  "flac",
]);

const MIME_TO_EXT: Record<string, string> = {
  "audio/webm": "webm",
  "video/webm": "webm",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/m4a": "m4a",
  "video/mp4": "mp4",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/wave": "wav",
  "audio/ogg": "ogg",
  "audio/opus": "ogg",
  "audio/flac": "flac",
};

export interface ValidatedAudio {
  buffer: Buffer;
  filename: string;
  mimeType: string;
  extension: string;
  sizeBytes: number;
  durationSeconds: number | null;
}

function normalizeMime(rawMime: string): string {
  return rawMime.split(";")[0]?.trim().toLowerCase() ?? "";
}

function extractExtension(filename: string): string {
  const parts = filename.toLowerCase().split(".");
  if (parts.length < 2) return "";
  return parts[parts.length - 1] ?? "";
}

/**
 * Inspects leading container magic bytes so spoofed MIME types or non-audio files
 * (HTML, executables, plain text) are rejected before calling AvalAI.
 */
function hasPlausibleAudioContainerHeader(buf: Buffer): boolean {
  if (buf.length < 12) return false;
  // WebM / Matroska EBML header: 1A 45 DF A3
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return true;
  }
  // RIFF....WAVE
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WAVE"
  ) {
    return true;
  }
  // OggS
  if (buf.subarray(0, 4).toString("ascii") === "OggS") {
    return true;
  }
  // fLaC
  if (buf.subarray(0, 4).toString("ascii") === "fLaC") {
    return true;
  }
  // MP4 / M4A: ....ftyp
  if (buf.subarray(4, 8).toString("ascii") === "ftyp") {
    return true;
  }
  // MP3 ID3 or MPEG sync frame (FF FB / FF F3 / FF F2 / FF E3)
  if (buf.subarray(0, 3).toString("ascii") === "ID3") {
    return true;
  }
  if (buf[0] === 0xff && ((buf[1] ?? 0) & 0xe0) === 0xe0) {
    return true;
  }
  // ADTS AAC sync: FF F1 or FF F9
  if (buf[0] === 0xff && (buf[1] === 0xf1 || buf[1] === 0xf9)) {
    return true;
  }
  return false;
}

export async function validateUploadedAudio(options: {
  file: File;
  reportedDurationSeconds?: number | null;
  maxDurationSeconds: number;
}): Promise<ValidatedAudio> {
  const { file, reportedDurationSeconds = null, maxDurationSeconds } = options;

  if (file.size < MIN_AUDIO_BYTES) {
    throw new AppError({
      code: "VALIDATION_ERROR",
      message: `Audio file too small (${file.size} bytes)`,
      userMessage: "فایل صوتی خالی یا خیلی کوتاه است. لطفاً دوباره ضبط کنید.",
      statusCode: 400,
    });
  }

  if (file.size > MAX_AUDIO_BYTES) {
    throw new AppError({
      code: "PAYLOAD_TOO_LARGE",
      message: `Audio file exceeds limit (${file.size} bytes)`,
      userMessage: "حجم فایل صوتی بیش از حد مجاز (۱۰ مگابایت) است.",
      statusCode: 413,
    });
  }

  if (
    reportedDurationSeconds !== null &&
    (!Number.isFinite(reportedDurationSeconds) ||
      reportedDurationSeconds <= 0 ||
      reportedDurationSeconds > maxDurationSeconds + 5)
  ) {
    throw new AppError({
      code: "VALIDATION_ERROR",
      message: `Audio duration out of bounds: ${reportedDurationSeconds}`,
      userMessage: `مدت زمان ضبط باید حداکثر ${maxDurationSeconds} ثانیه باشد.`,
      statusCode: 400,
    });
  }

  const mime = normalizeMime(file.type || "");
  const extFromName = extractExtension(file.name || "");
  const extFromMime = MIME_TO_EXT[mime] ?? "";
  const extension = extFromMime || extFromName;

  if (!extension || !ALLOWED_AUDIO_EXTENSIONS.has(extension)) {
    throw new AppError({
      code: "UNSUPPORTED_MEDIA_TYPE",
      message: `Unsupported audio format: mime=${mime}, ext=${extFromName}`,
      userMessage: "فرمت فایل صوتی پشتیبانی نمی‌شود.",
      statusCode: 415,
    });
  }

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  if (buffer.length < MIN_AUDIO_BYTES) {
    throw new AppError({
      code: "VALIDATION_ERROR",
      message: "Audio buffer empty after reading",
      userMessage: "فایل صوتی معتبر نیست یا خالی است.",
      statusCode: 400,
    });
  }

  if (!hasPlausibleAudioContainerHeader(buffer)) {
    throw new AppError({
      code: "UNSUPPORTED_MEDIA_TYPE",
      message: "Audio header signature mismatch",
      userMessage: "ساختار فایل صوتی معتبر نیست. لطفاً دوباره ضبط کنید.",
      statusCode: 415,
    });
  }

  const safeFilename = `recording.${extension}`;
  const effectiveMime = mime || `audio/${extension}`;

  return {
    buffer,
    filename: safeFilename,
    mimeType: effectiveMime,
    extension,
    sizeBytes: buffer.length,
    durationSeconds: reportedDurationSeconds,
  };
}
