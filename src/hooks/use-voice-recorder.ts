"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type RecorderStatus = "idle" | "recording" | "ready" | "error";

const CANDIDATE_MIME_TYPES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4",
  "audio/ogg;codecs=opus",
  "audio/ogg",
];

function selectSupportedMimeType(): string {
  if (typeof MediaRecorder === "undefined") return "";
  if (typeof MediaRecorder.isTypeSupported !== "function") return "";
  for (const mime of CANDIDATE_MIME_TYPES) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return "";
}

function extensionFromMime(mime: string): string {
  const lower = mime.toLowerCase();
  if (lower.includes("mp4") || lower.includes("m4a")) return "m4a";
  if (lower.includes("ogg")) return "ogg";
  if (lower.includes("wav")) return "wav";
  if (lower.includes("mpeg") || lower.includes("mp3")) return "mp3";
  return "webm";
}

export function useVoiceRecorder(maxDurationSeconds = 120) {
  const [status, setStatus] = useState<RecorderStatus>("idle");
  const [durationSeconds, setDurationSeconds] = useState(0);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedAtRef = useRef<number>(0);

  const cleanupStreamAndTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      cleanupStreamAndTimer();
      if (audioUrl) {
        URL.revokeObjectURL(audioUrl);
      }
    };
  }, [audioUrl, cleanupStreamAndTimer]);

  const stopRecording = useCallback(() => {
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== "inactive") {
      rec.stop();
    }
  }, []);

  const startRecording = useCallback(async () => {
    setErrorMessage(null);
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setStatus("error");
      setErrorMessage(
        "مرورگر شما از ضبط مستقیم صدا پشتیبانی نمی‌کند. می‌توانید فایل صوتی انتخاب کنید."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      streamRef.current = stream;
      chunksRef.current = [];

      const mimeType = selectSupportedMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        cleanupStreamAndTimer();
        const actualMime =
          recorder.mimeType || mimeType || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: actualMime });
        if (blob.size < 100) {
          setStatus("error");
          setErrorMessage("صدای ضبط‌شده خالی است. لطفاً دوباره امتحان کنید.");
          return;
        }
        const ext = extensionFromMime(actualMime);
        const file = new File([blob], `recording.${ext}`, {
          type: actualMime,
        });
        if (audioUrl) URL.revokeObjectURL(audioUrl);
        setAudioFile(file);
        setAudioUrl(URL.createObjectURL(blob));
        setStatus("ready");
      };

      recorder.onerror = () => {
        cleanupStreamAndTimer();
        setStatus("error");
        setErrorMessage("در ضبط صدا مشکلی پیش آمد. لطفاً دوباره تلاش کنید.");
      };

      startedAtRef.current = Date.now();
      setDurationSeconds(0);
      setStatus("recording");
      recorder.start(250);

      timerRef.current = setInterval(() => {
        const elapsed = Math.floor((Date.now() - startedAtRef.current) / 1000);
        setDurationSeconds(elapsed);
        if (elapsed >= maxDurationSeconds) {
          stopRecording();
        }
      }, 300);
    } catch (err) {
      cleanupStreamAndTimer();
      setStatus("error");
      if (
        err instanceof DOMException &&
        (err.name === "NotAllowedError" || err.name === "PermissionDeniedError")
      ) {
        setErrorMessage(
          "دسترسی به میکروفون داده نشد. لطفاً مجوز میکروفون را در مرورگر فعال کنید یا فایل صوتی بارگذاری کنید."
        );
      } else {
        setErrorMessage(
          "امکان دسترسی به میکروفون وجود ندارد. می‌توانید فایل صوتی انتخاب کنید."
        );
      }
    }
  }, [audioUrl, cleanupStreamAndTimer, maxDurationSeconds, stopRecording]);

  const setExternalAudioFile = useCallback(
    (file: File) => {
      setErrorMessage(null);
      if (audioUrl) URL.revokeObjectURL(audioUrl);
      setAudioFile(file);
      setAudioUrl(URL.createObjectURL(file));
      setDurationSeconds(0);
      setStatus("ready");
    },
    [audioUrl]
  );

  const resetRecording = useCallback(() => {
    cleanupStreamAndTimer();
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    setAudioFile(null);
    setAudioUrl(null);
    setDurationSeconds(0);
    setErrorMessage(null);
    setStatus("idle");
  }, [audioUrl, cleanupStreamAndTimer]);

  return {
    status,
    durationSeconds,
    audioFile,
    audioUrl,
    errorMessage,
    startRecording,
    stopRecording,
    resetRecording,
    setExternalAudioFile,
  };
}
