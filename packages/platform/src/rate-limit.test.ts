// Ported from AgentShift build2/infra src/lib/shift/rateLimit.test.ts + RealShift
// lib/__tests__/rateLimit.test.ts + AgentShift ops/rate-limit.test.ts, plus FundShift's named budgets.
import { afterEach, describe, expect, it, vi } from "vitest";
import { clientIp, createMemoryWindow, createRateLimiter, getRateLimitKey, rateLimitResponse, routeOf, type RateLimitBackend } from "./rate-limit";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const memoryOnly = () => createRateLimiter({ namespace: "test", env: () => ({}) });

describe("in-memory (no Upstash env)", () => {
  it("allows up to the limit, then blocks, with exact remaining", async () => {
    const rl = memoryOnly();
    const opts = { limit: 3, windowMs: 60_000 };
    const r = [] as Array<[boolean, number]>;
    for (let i = 0; i < 4; i++) {
      const x = await rl.check("k", opts);
      r.push([x.allowed, x.remaining]);
    }
    expect(r).toEqual([[true, 2], [true, 1], [true, 0], [false, 0]]);
    expect(rl.backendName()).toBe("memory");
  });
  it("keeps keys apart", async () => {
    const rl = memoryOnly();
    expect((await rl.check("a", { limit: 1, windowMs: 60_000 })).allowed).toBe(true);
    expect((await rl.check("b", { limit: 1, windowMs: 60_000 })).allowed).toBe(true);
  });
  it("is a sliding window: the oldest hit ages out", () => {
    const w = createMemoryWindow();
    const o = { limit: 2, windowMs: 1000 };
    expect(w.check("k", o, 0).allowed).toBe(true);
    expect(w.check("k", o, 500).allowed).toBe(true);
    expect(w.check("k", o, 900)).toEqual({ allowed: false, remaining: 0, resetAt: 1000 });
    expect(w.check("k", o, 1001).allowed).toBe(true);
  });
  it("resets after the window elapses", async () => {
    const rl = memoryOnly();
    expect((await rl.check("reset", { limit: 1, windowMs: 1 })).allowed).toBe(true);
    await new Promise((r) => setTimeout(r, 5));
    expect((await rl.check("reset", { limit: 1, windowMs: 1 })).allowed).toBe(true);
  });
});

describe("Upstash", () => {
  const env = { UPSTASH_REDIS_REST_URL: "https://redis.test/", UPSTASH_REDIS_REST_TOKEN: "tok" };

  it("meters through the REST pipeline: INCR then PEXPIRE NX on a namespaced, windowed key", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify([{ result: 4 }, { result: 1 }]), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(Date, "now").mockReturnValue(125_000);
    const rl = createRateLimiter({ namespace: "agentshift", env: () => env });
    const r = await rl.check("user:u1:/api/x", { limit: 3, windowMs: 60_000 });
    expect(r).toEqual({ allowed: false, remaining: 0, resetAt: 180_000 });
    expect(rl.backendName()).toBe("upstash");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://redis.test/pipeline");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
    expect(JSON.parse(String(init.body))).toEqual([
      ["INCR", "rl:agentshift:user:u1:/api/x:2"],
      ["PEXPIRE", "rl:agentshift:user:u1:/api/x:2", 60_000, "NX"],
    ]);
  });

  it("accepts the KV_REST_API_* aliases the Vercel integration injects", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify([{ result: 1 }, { result: 1 }])));
    vi.stubGlobal("fetch", fetchMock);
    const rl = createRateLimiter({ namespace: "x", env: () => ({ KV_REST_API_URL: "https://kv.test", KV_REST_API_TOKEN: "kv" }) });
    const r = await rl.check("k", { limit: 5, windowMs: 60_000 });
    expect(r.allowed).toBe(true);
    expect(r.remaining).toBe(4);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("reads env on every call (a var added after boot takes effect)", async () => {
    let e: Record<string, string> = {};
    const rl = createRateLimiter({ namespace: "x", env: () => e });
    expect(rl.backendName()).toBe("memory");
    e = env;
    expect(rl.backendName()).toBe("upstash");
  });

  it("fails OPEN to the in-memory window when Redis errors — and still limits per instance", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("boom", { status: 500 })));
    const errors: unknown[] = [];
    const rl = createRateLimiter({ namespace: "x", env: () => env, onBackendError: (e) => errors.push(e) });
    const opts = { limit: 2, windowMs: 60_000 };
    expect((await rl.check("down", opts)).allowed).toBe(true);
    expect((await rl.check("down", opts)).allowed).toBe(true);
    expect((await rl.check("down", opts)).allowed).toBe(false);
    expect(errors).toHaveLength(3);
  });

  it("fails open when the fetch throws (timeout, DNS) or Redis returns no count", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("timeout"); }));
    const rl = createRateLimiter({ namespace: "x", env: () => env });
    expect((await rl.check("t", { limit: 1, windowMs: 60_000 })).allowed).toBe(true);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify([{ error: "WRONGTYPE" }]))));
    expect((await rl.check("t2", { limit: 1, windowMs: 60_000 })).allowed).toBe(true);
  });
});

describe("custom backend + named budgets (FundShift)", () => {
  it("uses the injected store and fails open when it throws", async () => {
    const calls: string[] = [];
    const backend: RateLimitBackend = {
      name: "supabase-rpc",
      async hit(key, { limit }) {
        calls.push(key);
        if (key.includes("down")) throw new Error("rpc failed");
        return { allowed: true, remaining: limit - 1, resetAt: 0 };
      },
    };
    const rl = createRateLimiter({ namespace: "fundshift", backend, limits: { shift: { limit: 40, windowMs: 3_600_000 } } });
    expect(rl.backendName()).toBe("supabase-rpc");
    expect(await rl.checkNamed("shift", "u1")).toMatchObject({ allowed: true, remaining: 39 });
    expect(calls).toEqual(["shift:u1"]);
    expect((await rl.check("down", { limit: 1, windowMs: 1000 })).allowed).toBe(true);
  });
  it("an unknown budget name gets the conservative default, never unlimited", async () => {
    const rl = createRateLimiter({ namespace: "x", backend: "memory", defaultLimit: { limit: 2, windowMs: 60_000 } });
    expect((await rl.checkNamed("typo", "u")).allowed).toBe(true);
    expect((await rl.checkNamed("typo", "u")).allowed).toBe(true);
    expect((await rl.checkNamed("typo", "u")).allowed).toBe(false);
  });
});

describe("keys", () => {
  it("scopes a signed-in user per route, so one endpoint cannot drain another", () => {
    const a = getRateLimitKey(new Request("https://a.test/api/drive/ask"), "u1");
    expect(a).toBe("user:u1:/api/drive/ask");
    expect(getRateLimitKey(new Request("https://a.test/api/shift/chat/"), "u1")).toBe("user:u1:/api/shift/chat");
    expect(getRateLimitKey(new Request("https://a.test/api/drive/ask?q=1"), "u1")).toBe(a);
  });
  it("reads a NextRequest's nextUrl when present", () => {
    expect(getRateLimitKey({ url: "https://x/ignored", nextUrl: { pathname: "/api/discover/" }, headers: new Headers() }, "u1")).toBe("user:u1:/api/discover");
  });
  it("collapses record ids so a per-record URL shares one budget", () => {
    expect(routeOf("https://a.test/api/esign/documents/3f2b8c1e-9a4d-4e2f-8b1a-0c9d8e7f6a5b/send")).toBe("/api/esign/documents/:id/send");
    expect(routeOf("https://a.test/api/party/Ab3dEf6hIj9kLm2nOp5qRs8t/note")).toBe("/api/party/:id/note");
    expect(routeOf("https://a.test/api/brokerage/ledger/snapshots/42")).toBe("/api/brokerage/ledger/snapshots/:id");
    expect(routeOf("https://a.test/api/cron/homeowner-anniversary")).toBe("/api/cron/homeowner-anniversary");
    expect(routeOf("/api/relative/7")).toBe("/api/relative/:id");
    expect(routeOf("https://a.test/")).toBe("/");
  });
  it("keys anonymous callers by the first forwarded hop, then x-real-ip", () => {
    expect(getRateLimitKey(new Request("https://a.test/x", { headers: { "x-forwarded-for": "203.0.113.9, 10.0.0.1" } }))).toBe("ip:203.0.113.9");
    expect(clientIp(new Request("https://a.test/x", { headers: { "x-real-ip": "198.51.100.7" } }))).toBe("198.51.100.7");
    expect(getRateLimitKey(new Request("https://a.test/x"))).toBe("ip:unknown");
  });
});

describe("rateLimitResponse", () => {
  it("is a 429 with Retry-After in whole seconds (at least 1)", async () => {
    vi.spyOn(Date, "now").mockReturnValue(10_000);
    const res = rateLimitResponse(12_400);
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("3");
    expect(res.headers.get("X-RateLimit-Reset")).toBe("13");
    expect(rateLimitResponse(9_000).headers.get("Retry-After")).toBe("1");
    expect((await rateLimitResponse(12_000, "Slow down.").json()).error).toBe("Slow down.");
  });
});
