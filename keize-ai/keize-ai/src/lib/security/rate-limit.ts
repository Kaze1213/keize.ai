import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

const localBuckets = new Map<string, { count: number; resetAt: number }>();

let upstashLimiter: Ratelimit | null = null;

function getUpstashLimiter(): Ratelimit | null {
  if (upstashLimiter) return upstashLimiter;
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return null;

  const redis = new Redis({ url, token });
  upstashLimiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(20, "1 m"),
    analytics: true,
    prefix: "keize:ratelimit",
  });
  return upstashLimiter;
}

export async function checkRateLimit(
  identifier: string,
  limitPerMinute = 20
): Promise<{ allowed: boolean; remaining: number }> {
  const limiter = getUpstashLimiter();
  if (limiter) {
    const res = await limiter.limit(identifier);
    return { allowed: res.success, remaining: res.remaining };
  }

  // In-memory sliding window fallback for single-instance local development
  const now = Date.now();
  const entry = localBuckets.get(identifier);
  if (!entry || now > entry.resetAt) {
    localBuckets.set(identifier, { count: 1, resetAt: now + 60_000 });
    return { allowed: true, remaining: limitPerMinute - 1 };
  }

  if (entry.count >= limitPerMinute) {
    return { allowed: false, remaining: 0 };
  }

  entry.count += 1;
  return { allowed: true, remaining: limitPerMinute - entry.count };
}
