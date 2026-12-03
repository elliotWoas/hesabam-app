import { RateLimitError } from "@/lib/errors";

interface Bucket {
  timestamps: number[];
}

const buckets = new Map<string, Bucket>();
let lastPrune = Date.now();

function pruneOldBuckets(now: number, maxWindowMs: number): void {
  if (now - lastPrune < 60_000) return;
  lastPrune = now;
  for (const [key, bucket] of buckets.entries()) {
    bucket.timestamps = bucket.timestamps.filter((t) => now - t < maxWindowMs);
    if (bucket.timestamps.length === 0) {
      buckets.delete(key);
    }
  }
}

export function enforceRateLimit(options: {
  key: string;
  limit: number;
  windowMs: number;
}): void {
  if (process.env.NODE_ENV === "test") return;

  const now = Date.now();
  pruneOldBuckets(now, options.windowMs);

  const bucket = buckets.get(options.key) ?? { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter(
    (t) => now - t < options.windowMs
  );

  if (bucket.timestamps.length >= options.limit) {
    throw new RateLimitError();
  }

  bucket.timestamps.push(now);
  buckets.set(options.key, bucket);
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || "unknown";
  }
  return request.headers.get("x-real-ip") ?? "local";
}
