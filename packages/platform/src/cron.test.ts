// Ported from AgentShift src/lib/cron-auth.test.ts, plus RealShift's cron-guard behaviour.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createCronGuard, isAuthorizedCron, requireCron, timingSafeEqualString, type CronAlert } from "./cron";

const saved = { ...process.env };
afterEach(() => {
  process.env = { ...saved };
});

describe("isAuthorizedCron", () => {
  it("accepts the exact bearer token", () => {
    expect(isAuthorizedCron("Bearer s3cret", "s3cret")).toBe(true);
  });
  it("rejects a wrong token of the same length", () => {
    expect(isAuthorizedCron("Bearer s3cres", "s3cret")).toBe(false);
  });
  it("rejects a prefix or a longer token without throwing", () => {
    expect(isAuthorizedCron("Bearer s3c", "s3cret")).toBe(false);
    expect(isAuthorizedCron("Bearer s3cret-and-more", "s3cret")).toBe(false);
  });
  it("requires the Bearer scheme", () => {
    expect(isAuthorizedCron("s3cret", "s3cret")).toBe(false);
    expect(isAuthorizedCron("Basic s3cret", "s3cret")).toBe(false);
  });
  it("rejects a missing header", () => {
    expect(isAuthorizedCron(null, "s3cret")).toBe(false);
    expect(isAuthorizedCron(undefined, "s3cret")).toBe(false);
  });
  it("fails closed when no secret is configured, even with a matching header", () => {
    expect(isAuthorizedCron("Bearer ", "")).toBe(false);
    expect(isAuthorizedCron("Bearer undefined", undefined)).toBe(false);
    expect(isAuthorizedCron("Bearer null", null)).toBe(false);
  });
  it("compares multi-byte secrets byte-wise", () => {
    expect(timingSafeEqualString("ü", "ü")).toBe(true);
    expect(timingSafeEqualString("ü", "u")).toBe(false);
  });
});

describe("requireCron", () => {
  const req = (auth?: string) => new Request("https://x.test/api/cron/x", { headers: auth ? { authorization: auth } : {} });
  const quiet = () => {};

  it("returns null (authorised) for the right bearer token", () => {
    process.env.CRON_SECRET = "cron-secret";
    expect(requireCron(req("Bearer cron-secret"))).toBeNull();
  });
  it("returns a 401 for a wrong token or no header", () => {
    process.env.CRON_SECRET = "cron-secret";
    expect(requireCron(req("Bearer nope"))?.status).toBe(401);
    expect(requireCron(req())?.status).toBe(401);
  });
  it("returns a 401 when CRON_SECRET is unset — fail closed, in EVERY environment", () => {
    delete process.env.CRON_SECRET;
    for (const env of ["production", "development", "test"]) {
      process.env.NODE_ENV = env;
      expect(requireCron(req("Bearer anything"), { log: quiet })?.status).toBe(401);
      expect(requireCron(req(), { log: quiet })?.status).toBe(401);
    }
  });
  it("takes an explicit secret (plain Node servers, tests)", () => {
    expect(requireCron(req("Bearer abc"), { secret: "abc" })).toBeNull();
    expect(requireCron(req("Bearer abc"), { secret: "", log: quiet })?.status).toBe(401);
  });
});

describe("createCronGuard", () => {
  it("CronFailures counts per-item failures and alerts ONCE with the first message", async () => {
    const alerts: CronAlert[] = [];
    const { CronFailures } = createCronGuard({ alert: (a) => { alerts.push(a); } });
    const f = new CronFailures("rent-reminders");
    await f.flush();
    expect(alerts).toHaveLength(0);
    f.add({ message: "column x does not exist" }, "property 1");
    f.add("second");
    await f.flush();
    expect(alerts).toEqual([{ level: "error", source: "cron", route: "/api/cron/rent-reminders", message: "[cron/rent-reminders] 2 per-item queries failed — first: property 1: column x does not exist" }]);
  });
  it("cronQueryFailed alerts and returns a 500 so the scheduler marks the run failed", async () => {
    const alert = vi.fn();
    const { cronQueryFailed } = createCronGuard({ alert });
    const res = await cronQueryFailed("digest", "permission denied");
    expect(res.status).toBe(500);
    expect(alert).toHaveBeenCalledWith(expect.objectContaining({ message: "[cron/digest] query failed: permission denied" }));
  });
  it("runCron passes a body through, and turns a throw into an alert + 500 (never swallowed)", async () => {
    const alert = vi.fn(async () => { throw new Error("alerting down"); });
    const { runCron } = createCronGuard({ alert, routePrefix: "/cron" });
    expect((await runCron("ok", async () => Response.json({ ok: true }))).status).toBe(200);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await runCron("boom", async () => { throw new Error("kaput"); });
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "kaput" });
    expect(alert).toHaveBeenCalledWith(expect.objectContaining({ route: "/cron/boom" }));
  });
});
