import type { MiddlewareHandler } from "hono";

/**
 * Adds baseline HTTP security headers suitable for public VPS / SaaS deployments.
 */
export function securityHeaders(): MiddlewareHandler {
  return async (c, next) => {
    await next();
    c.header("X-Content-Type-Options", "nosniff");
    c.header("X-Frame-Options", "DENY");
    c.header("Referrer-Policy", "strict-origin-when-cross-origin");
    c.header("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  };
}

interface Bucket {
  count: number;
  resetAt: number;
}

/**
 * Lightweight zero-dependency sliding-window rate limiter per IP + route bucket.
 */
export function rateLimit(opts: { windowMs: number; max: number; keyPrefix: string }): MiddlewareHandler {
  const buckets = new Map<string, Bucket>();

  // Periodic cleanup so map never leaks memory
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [k, b] of buckets.entries()) {
      if (b.resetAt <= now) buckets.delete(k);
    }
  }, Math.max(30_000, opts.windowMs));
  timer.unref();

  return async (c, next) => {
    const forwarded = c.req.header("x-forwarded-for")?.split(",")[0]?.trim();
    const ip = forwarded || c.req.header("x-real-ip") || "local";
    const key = `${opts.keyPrefix}:${ip}`;
    const now = Date.now();
    let bucket = buckets.get(key);

    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 1, resetAt: now + opts.windowMs };
      buckets.set(key, bucket);
    } else {
      bucket.count += 1;
    }

    c.header("X-RateLimit-Limit", String(opts.max));
    c.header("X-RateLimit-Remaining", String(Math.max(0, opts.max - bucket.count)));

    if (bucket.count > opts.max) {
      return c.json({ error: "Too many requests. Please slow down." }, 429);
    }

    await next();
  };
}
