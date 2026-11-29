/**
 * Rate limiting — framework-free (Next route handlers, the GroundShift Node server, edge).
 *
 * Sources (most advanced of each part):
 *   - Upstash REST fixed window, KV_REST_API_* aliases, 1.5 s timeout, fail OPEN to the
 *     in-memory window, env read per call, "no count" treated as an outage:
 *     AgentShift build2/infra src/lib/shift/rateLimit.ts (ported from RealShift 83a8593).
 *   - In-memory sliding window: AgentShift src/lib/ops/rate-limit.ts (exact `remaining`,
 *     bounded memory). RealShift's in-memory fallback is a fixed window.
 *   - Per-user keys scoped per ROUTE (`user:<id>:<route>`): RealShift 2b48056 (audit
 *     2026-11-26); id-like segments collapse to `:id`: AgentShift build2/infra, so
 *     /api/esign/documents/<uuid>/send is ONE budget, not one per document.
 *   - Named budgets with a conservative default for an unknown name, and a pluggable
 *     backend: FundShift origin/master lib/ratelimit.ts (its Supabase RPC
 *     `check_rate_limit` plugs in as a custom backend).
 *
 * Fail-open rule: a limiter outage degrades to the per-instance window; it never 429s
 * everyone. Per-instance alone bounds abuse rather than metering it exactly.
 */

export interface RateLimitOptions {
  limit: number;
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number;
}

/** A distributed store. Throw (or reject) on an outage: the limiter then fails open to memory. */
export interface RateLimitBackend {
  readonly name: string;
  hit(key: string, opts: RateLimitOptions, now: number): Promise<RateLimitResult>;
}

type Env = Record<string, string | undefined>;

function processEnv(): Env {
  const p = (globalThis as { process?: { env?: Env } }).process;
  return p?.env ?? {};
}

// ── In-memory sliding window ────────────────────────────────────────────────

export interface MemoryWindow {
  check(key: string, opts: RateLimitOptions, now?: number): RateLimitResult;
}

/** Per-instance sliding window. Bounded: idle keys are swept once per window. */
export function createMemoryWindow(): MemoryWindow {
  const hits = new Map<string, number[]>();
  let lastSweep = 0;
  let sweepEvery = 60_000;

  const prune = (key: string, windowMs: number, now: number) => {
    const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    if (list.length === 0) hits.delete(key);
    else hits.set(key, list);
    return list;
  };

  return {
    check(key, { limit, windowMs }, now = Date.now()) {
      sweepEvery = Math.min(sweepEvery, windowMs);
      if (now - lastSweep >= sweepEvery || hits.size > 5000) {
        lastSweep = now;
        for (const [k, list] of hits) if (list.every((t) => now - t >= windowMs)) hits.delete(k);
      }
      const list = prune(key, windowMs, now);
      if (list.length >= limit) {
        return { allowed: false, remaining: 0, resetAt: list[0] + windowMs };
      }
      list.push(now);
      hits.set(key, list);
      return { allowed: true, remaining: Math.max(0, limit - list.length), resetAt: list[0] + windowMs };
    },
  };
}

// ── Upstash Redis (REST) fixed window ───────────────────────────────────────

/** The Upstash endpoint + token from env (native names or the Vercel KV_* aliases), or null. */
export function upstashFromEnv(env: Env = processEnv()): { url: string; token: string } | null {
  const url = env.UPSTASH_REDIS_REST_URL ?? env.KV_REST_API_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN ?? env.KV_REST_API_TOKEN;
  return url && token ? { url: url.replace(/\/+$/, ""), token } : null;
}

/** Atomic INCR + one-shot PEXPIRE NX on `rl:<namespace>:<key>:<window>` through the REST pipeline. */
export function upstashBackend(cfg: { url: string; token: string; namespace: string; timeoutMs?: number; fetch?: typeof fetch }): RateLimitBackend {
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
          ["PEXPIRE", redisKey, windowMs, "NX"],
        ]),
        // A slow Redis must not stall the request — fall open after the timeout.
        signal: AbortSignal.timeout(cfg.timeoutMs ?? 1500),
      });
      if (!res.ok) throw new Error(`upstash ${res.status}`);
      const data = (await res.json()) as Array<{ result?: number; error?: string }>;
      const count = data?.[0]?.result;
      if (typeof count !== "number") throw new Error(data?.[0]?.error ?? "upstash: no count");
      return { allowed: count <= limit, remaining: Math.max(0, limit - count), resetAt };
    },
  };
}

// ── The limiter ─────────────────────────────────────────────────────────────

export interface RateLimiterOptions {
  /** Redis key namespace — the product slug ("realshift"), so products can share one Upstash DB. */
  namespace: string;
  /**
   * The distributed store. Default "auto": Upstash when the env names it, else memory only.
   * Pass a backend (e.g. FundShift's Supabase RPC) to use that instead.
   */
  backend?: "auto" | "memory" | RateLimitBackend;
  /** Env to read Upstash settings from (default process.env), read on every call. */
  env?: () => Env;
  /** Named budgets for checkNamed(). */
  limits?: Readonly<Record<string, Readonly<RateLimitOptions>>>;
  /** Budget for a name that is not in `limits` — so a typo never disables limiting. */
  defaultLimit?: Readonly<RateLimitOptions>;
  /** Called when the distributed backend fails and the limiter fails open. */
  onBackendError?: (err: unknown) => void;
}

export interface RateLimiter {
  check(key: string, opts: RateLimitOptions): Promise<RateLimitResult>;
  /** A named budget (FundShift style): key = `<name>:<identity>`. Unknown names get defaultLimit. */
  checkNamed(name: string, identity: string): Promise<RateLimitResult>;
  /** Which store is metering right now — for /api/health. Never names a secret. */
  backendName(): string;
}

export function createRateLimiter(opts: RateLimiterOptions): RateLimiter {
  const memory = createMemoryWindow();
  const env = opts.env ?? processEnv;
  const defaultLimit = opts.defaultLimit ?? { limit: 30, windowMs: 60 * 60 * 1000 };

  const backend = (): RateLimitBackend | null => {
    if (opts.backend === "memory") return null;
    if (opts.backend && opts.backend !== "auto") return opts.backend;
    const up = upstashFromEnv(env());
    return up ? upstashBackend({ ...up, namespace: opts.namespace }) : null;
  };

  async function check(key: string, o: RateLimitOptions): Promise<RateLimitResult> {
    const b = backend();
    const now = Date.now();
    if (!b) return memory.check(key, o, now);
    try {
      return await b.hit(key, o, now);
    } catch (err) {
      try {
        opts.onBackendError?.(err);
      } catch {
        /* never let the hook throw */
      }
      // Fail OPEN to the in-memory window: an outage degrades instead of 429ing everyone.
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
    },
  };
}

// ── Keys ────────────────────────────────────────────────────────────────────

type HeaderBag = { get(name: string): string | null };

/** The caller's IP as the platform reports it (first x-forwarded-for hop), else x-real-ip, else "unknown". */
export function clientIp(req: { headers: HeaderBag }): string {
  const forwarded = req.headers.get("x-forwarded-for");
  const first = forwarded ? forwarded.split(",")[0].trim() : "";
  return first || req.headers.get("x-real-ip")?.trim() || "unknown";
}

// A path segment that names a record rather than a route: a UUID, a long token that
// carries a digit (route names like `homeowner-anniversary` carry none), or a number.
const ID_SEGMENT = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|(?=[A-Za-z_-]*\d)[A-Za-z0-9_-]{20,}|\d+)$/i;

/** Route part of a key: pathname, query and trailing slash dropped, id segments → `:id`. Pure. */
export function routeOf(url: string | { url: string; nextUrl?: { pathname: string } }): string {
  let path = "";
  try {
    if (typeof url === "string") path = new URL(url, "http://x").pathname;
    else path = url.nextUrl?.pathname ?? new URL(url.url, "http://x").pathname;
  } catch {
    path = "";
  }
  const parts = path.split("/").filter(Boolean).map((s) => (ID_SEGMENT.test(s) ? ":id" : s));
  return parts.length ? `/${parts.join("/")}` : "/";
}

/**
 * Authenticated: `user:<id>:<route>` (each route its own budget). Anonymous:
 * `ip:<addr>` (route-agnostic; public callers prefix their own key, e.g. `party:ip:…`).
 */
export function getRateLimitKey(req: { url: string; headers: HeaderBag; nextUrl?: { pathname: string } }, userId?: string | null): string {
  if (userId) return `user:${userId}:${routeOf(req)}`;
  return `ip:${clientIp(req)}`;
}

/** Retry-After / X-RateLimit-Reset headers for a 429 (plain object, for any server). */
export function rateLimitHeaders(resetAt: number, now = Date.now()): Record<string, string> {
  const retryAfter = Math.max(1, Math.ceil((resetAt - now) / 1000));
  return { "Retry-After": String(retryAfter), "X-RateLimit-Reset": String(Math.ceil(resetAt / 1000)) };
}

/** A 429 with Retry-After in whole seconds (at least 1). A standard Response — return it from a Next route. */
export function rateLimitResponse(resetAt: number, message = "Too many requests. Please slow down."): Response {
  return Response.json({ error: message }, { status: 429, headers: rateLimitHeaders(resetAt) });
}
