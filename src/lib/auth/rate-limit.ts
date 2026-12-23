/**
 * Defense-in-depth sliding-window rate limiter.
 *
 * SERVERLESS LIMITATION (Vercel / AWS Lambda):
 * In-memory `Map` state only persists within a single warm isolate/instance.
 * Cold starts reset buckets and concurrent instances do not share counters.
 *
 * PRODUCTION RECOMMENDATION:
 * - Per-account PIN brute-force protection is ALREADY durable in PostgreSQL via
 *   `public.record_failed_pin_attempt()` (atomic row-level increment + lockout).
 * - For distributed IP-level throttling across all Vercel regions/instances,
 *   back this limiter with Upstash Redis (`@upstash/ratelimit`) or Vercel KV.
 */

export const MAX_FAILED_PIN_ATTEMPTS = 5;
export const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes
export const INVITE_JOIN_MAX_ATTEMPTS = 6;
export const INVITE_JOIN_WINDOW_MS = 60_000;

interface RateLimitBucket {
  timestamps: number[];
}

const buckets = new Map<string, RateLimitBucket>();

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
}

export function checkRateLimit(
  key: string,
  options: { maxAttempts?: number; windowMs?: number; now?: number } = {},
): RateLimitResult {
  const maxAttempts = options.maxAttempts ?? 10;
  const windowMs = options.windowMs ?? 60_000;
  const now = options.now ?? Date.now();
  const windowStart = now - windowMs;

  const existing = buckets.get(key);
  const recent = existing
    ? existing.timestamps.filter((ts) => ts > windowStart)
    : [];

  if (recent.length >= maxAttempts) {
    const oldest = recent[0] ?? now;
    const retryAfterMs = Math.max(0, oldest + windowMs - now);
    buckets.set(key, { timestamps: recent });
    return { allowed: false, remaining: 0, retryAfterMs };
  }

  recent.push(now);
  buckets.set(key, { timestamps: recent });

  return {
    allowed: true,
    remaining: Math.max(0, maxAttempts - recent.length),
    retryAfterMs: 0,
  };
}

/**
 * Convenience wrapper for rate-limiting group invitation code join attempts.
 */
export function checkInviteJoinRateLimit(
  userId: string,
  now?: number,
): RateLimitResult {
  return checkRateLimit(`invite-join:${userId}`, {
    maxAttempts: INVITE_JOIN_MAX_ATTEMPTS,
    windowMs: INVITE_JOIN_WINDOW_MS,
    now,
  });
}

export function resetRateLimitKey(key: string): void {
  buckets.delete(key);
}

/**
 * Pure helper computing next lockout state (mirrored atomically in SQL
 * inside `public.record_failed_pin_attempt`).
 */
export function computeNextLockoutState(
  currentFailedAttempts: number,
  nowMs: number = Date.now(),
): { failedAttempts: number; lockedUntil: string | null } {
  const nextAttempts = currentFailedAttempts + 1;
  if (nextAttempts >= MAX_FAILED_PIN_ATTEMPTS) {
    return {
      failedAttempts: nextAttempts,
      lockedUntil: new Date(nowMs + LOCKOUT_DURATION_MS).toISOString(),
    };
  }

  return {
    failedAttempts: nextAttempts,
    lockedUntil: null,
  };
}

export function isAccountLocked(
  lockedUntil: string | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  if (!lockedUntil) return false;
  const expiresAt = Date.parse(lockedUntil);
  return Number.isFinite(expiresAt) && expiresAt > nowMs;
}
