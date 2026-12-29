/**
 * Lightweight sliding-window rate limiter per IP + bucket.
 * Works inside both Cloudflare Workers isolates and Node.js server processes.
 */

interface BucketEntry {
  timestamps: number[];
}

const buckets = new Map<string, BucketEntry>();
let lastCleanupAt = Date.now();

function cleanupStale(now: number, windowMs: number) {
  if (now - lastCleanupAt < 60_000) return;
  lastCleanupAt = now;
  const cutoff = now - Math.max(windowMs, 120_000);
  for (const [k, v] of buckets.entries()) {
    const kept = v.timestamps.filter((t) => t > cutoff);
    if (kept.length === 0) {
      buckets.delete(k);
    } else {
      v.timestamps = kept;
    }
  }
}

export function getClientIp(request: Request): string {
  const cfIp = request.headers.get('CF-Connecting-IP');
  if (cfIp) return cfIp.trim();
  const forwarded = request.headers.get('X-Forwarded-For');
  if (forwarded) return forwarded.split(',')[0].trim();
  const realIp = request.headers.get('X-Real-IP');
  if (realIp) return realIp.trim();
  return 'local';
}

export function checkRateLimit(
  request: Request,
  bucketName: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  cleanupStale(now, windowMs);

  const key = `${bucketName}:${getClientIp(request)}`;
  const cutoff = now - windowMs;
  const existing = buckets.get(key);
  const timestamps = (existing?.timestamps ?? []).filter((t) => t > cutoff);

  if (timestamps.length >= maxRequests) {
    const oldest = timestamps[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    buckets.set(key, { timestamps });
    return { allowed: false, retryAfterSec };
  }

  timestamps.push(now);
  buckets.set(key, { timestamps });
  return { allowed: true, retryAfterSec: 0 };
}
