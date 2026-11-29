'use strict';

// src/rate-limit.ts
function processEnv() {
  const p = globalThis.process;
  return p?.env ?? {};
}
function createMemoryWindow() {
  const hits = /* @__PURE__ */ new Map();
  let lastSweep = 0;
  let sweepEvery = 6e4;
  const prune = (key, windowMs, now) => {
    const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    if (list.length === 0) hits.delete(key);
    else hits.set(key, list);
    return list;
  };
  return {
    check(key, { limit, windowMs }, now = Date.now()) {
      sweepEvery = Math.min(sweepEvery, windowMs);
      if (now - lastSweep >= sweepEvery || hits.size > 5e3) {
        lastSweep = now;
        for (const [k, list2] of hits) if (list2.every((t) => now - t >= windowMs)) hits.delete(k);
      }
      const list = prune(key, windowMs, now);
      if (list.length >= limit) {
        return { allowed: false, remaining: 0, resetAt: list[0] + windowMs };
      }
      list.push(now);
      hits.set(key, list);
      return { allowed: true, remaining: Math.max(0, limit - list.length), resetAt: list[0] + windowMs };
    }
  };
}
function upstashFromEnv(env = processEnv()) {
  const url = env.UPSTASH_REDIS_REST_URL ?? env.KV_REST_API_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN ?? env.KV_REST_API_TOKEN;
  return url && token ? { url: url.replace(/\/+$/, ""), token } : null;
}
function upstashBackend(cfg) {
  return {
    name: "upstash",
    async hit(key, { limit, windowMs }, now) {
      const windowStart = Math.floor(now / windowMs);
      const resetAt = (windowStart + 1) * windowMs;
      const redisKey = `rl:${cfg.namespace}:${key}:${windowStart}`;
      const f = cfg.fetch ?? fetch;
      const res = await f(`${cfg.url}/pipeline`, {
        method: "POST",
        headers: { Authorization: `Bearer ${cfg.token}`, "Content-Type": "application/json" },
        body: JSON.stringify([
          ["INCR", redisKey],
          ["PEXPIRE", redisKey, windowMs, "NX"]
        ]),
        // A slow Redis must not stall the request — fall open after the timeout.
        signal: AbortSignal.timeout(cfg.timeoutMs ?? 1500)
      });
      if (!res.ok) throw new Error(`upstash ${res.status}`);
      const data = await res.json();
      const count = data?.[0]?.result;
      if (typeof count !== "number") throw new Error(data?.[0]?.error ?? "upstash: no count");
      return { allowed: count <= limit, remaining: Math.max(0, limit - count), resetAt };
    }
  };
}
function createRateLimiter(opts) {
  const memory = createMemoryWindow();
  const env = opts.env ?? processEnv;
  const defaultLimit = opts.defaultLimit ?? { limit: 30, windowMs: 60 * 60 * 1e3 };
  const backend = () => {
    if (opts.backend === "memory") return null;
    if (opts.backend && opts.backend !== "auto") return opts.backend;
    const up = upstashFromEnv(env());
    return up ? upstashBackend({ ...up, namespace: opts.namespace }) : null;
  };
  async function check(key, o) {
    const b = backend();
    const now = Date.now();
    if (!b) return memory.check(key, o, now);
    try {
      return await b.hit(key, o, now);
    } catch (err) {
      try {
        opts.onBackendError?.(err);
      } catch {
      }
      return memory.check(key, o, now);
    }
  }
  return {
    check,
    checkNamed(name, identity) {
      const budget = opts.limits?.[name] ?? defaultLimit;
      return check(`${name}:${identity}`, budget);
    },
    backendName() {
      return backend()?.name ?? "memory";
    }
  };
}
function clientIp(req) {
  const forwarded = req.headers.get("x-forwarded-for");
  const first = forwarded ? forwarded.split(",")[0].trim() : "";
  return first || req.headers.get("x-real-ip")?.trim() || "unknown";
}
var ID_SEGMENT = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|(?=[A-Za-z_-]*\d)[A-Za-z0-9_-]{20,}|\d+)$/i;
function routeOf(url) {
  let path = "";
  try {
    if (typeof url === "string") path = new URL(url, "http://x").pathname;
    else path = url.nextUrl?.pathname ?? new URL(url.url, "http://x").pathname;
  } catch {
    path = "";
  }
  const parts = path.split("/").filter(Boolean).map((s) => ID_SEGMENT.test(s) ? ":id" : s);
  return parts.length ? `/${parts.join("/")}` : "/";
}
function getRateLimitKey(req, userId) {
  if (userId) return `user:${userId}:${routeOf(req)}`;
  return `ip:${clientIp(req)}`;
}
function rateLimitHeaders(resetAt, now = Date.now()) {
  const retryAfter = Math.max(1, Math.ceil((resetAt - now) / 1e3));
  return { "Retry-After": String(retryAfter), "X-RateLimit-Reset": String(Math.ceil(resetAt / 1e3)) };
}
function rateLimitResponse(resetAt, message = "Too many requests. Please slow down.") {
  return Response.json({ error: message }, { status: 429, headers: rateLimitHeaders(resetAt) });
}

exports.clientIp = clientIp;
exports.createMemoryWindow = createMemoryWindow;
exports.createRateLimiter = createRateLimiter;
exports.getRateLimitKey = getRateLimitKey;
exports.rateLimitHeaders = rateLimitHeaders;
exports.rateLimitResponse = rateLimitResponse;
exports.routeOf = routeOf;
exports.upstashBackend = upstashBackend;
exports.upstashFromEnv = upstashFromEnv;
