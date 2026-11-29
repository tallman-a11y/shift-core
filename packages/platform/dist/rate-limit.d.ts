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
interface RateLimitOptions {
    limit: number;
    windowMs: number;
}
interface RateLimitResult {
    allowed: boolean;
    remaining: number;
    resetAt: number;
}
/** A distributed store. Throw (or reject) on an outage: the limiter then fails open to memory. */
interface RateLimitBackend {
    readonly name: string;
    hit(key: string, opts: RateLimitOptions, now: number): Promise<RateLimitResult>;
}
type Env = Record<string, string | undefined>;
interface MemoryWindow {
    check(key: string, opts: RateLimitOptions, now?: number): RateLimitResult;
}
/** Per-instance sliding window. Bounded: idle keys are swept once per window. */
declare function createMemoryWindow(): MemoryWindow;
/** The Upstash endpoint + token from env (native names or the Vercel KV_* aliases), or null. */
declare function upstashFromEnv(env?: Env): {
    url: string;
    token: string;
} | null;
/** Atomic INCR + one-shot PEXPIRE NX on `rl:<namespace>:<key>:<window>` through the REST pipeline. */
declare function upstashBackend(cfg: {
    url: string;
    token: string;
    namespace: string;
    timeoutMs?: number;
    fetch?: typeof fetch;
}): RateLimitBackend;
interface RateLimiterOptions {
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
interface RateLimiter {
    check(key: string, opts: RateLimitOptions): Promise<RateLimitResult>;
    /** A named budget (FundShift style): key = `<name>:<identity>`. Unknown names get defaultLimit. */
    checkNamed(name: string, identity: string): Promise<RateLimitResult>;
    /** Which store is metering right now — for /api/health. Never names a secret. */
    backendName(): string;
}
declare function createRateLimiter(opts: RateLimiterOptions): RateLimiter;
type HeaderBag = {
    get(name: string): string | null;
};
/** The caller's IP as the platform reports it (first x-forwarded-for hop), else x-real-ip, else "unknown". */
declare function clientIp(req: {
    headers: HeaderBag;
}): string;
/** Route part of a key: pathname, query and trailing slash dropped, id segments → `:id`. Pure. */
declare function routeOf(url: string | {
    url: string;
    nextUrl?: {
        pathname: string;
    };
}): string;
/**
 * Authenticated: `user:<id>:<route>` (each route its own budget). Anonymous:
 * `ip:<addr>` (route-agnostic; public callers prefix their own key, e.g. `party:ip:…`).
 */
declare function getRateLimitKey(req: {
    url: string;
    headers: HeaderBag;
    nextUrl?: {
        pathname: string;
    };
}, userId?: string | null): string;
/** Retry-After / X-RateLimit-Reset headers for a 429 (plain object, for any server). */
declare function rateLimitHeaders(resetAt: number, now?: number): Record<string, string>;
/** A 429 with Retry-After in whole seconds (at least 1). A standard Response — return it from a Next route. */
declare function rateLimitResponse(resetAt: number, message?: string): Response;

export { type MemoryWindow, type RateLimitBackend, type RateLimitOptions, type RateLimitResult, type RateLimiter, type RateLimiterOptions, clientIp, createMemoryWindow, createRateLimiter, getRateLimitKey, rateLimitHeaders, rateLimitResponse, routeOf, upstashBackend, upstashFromEnv };
