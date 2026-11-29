// Ported from AgentShift build2/infra src/lib/reportClientError.test.ts, plus RealShift's
// production-only gate and the ingest-route helpers.
import { afterEach, describe, expect, it, vi } from "vitest";
import { clientReportLevel, clip, createClientErrorReporter, readClientErrorBody } from "./errors";
import { createBotSignals } from "./bot";

afterEach(() => vi.unstubAllGlobals());

function setup(fetchImpl: () => Promise<unknown>, opts: { ua?: string; listeners?: Record<string, () => void> } = {}) {
  const listeners = opts.listeners ?? {};
  vi.stubGlobal("window", { location: { pathname: "/dashboard" }, outerWidth: 1200, outerHeight: 800, addEventListener: (t: string, fn: () => void) => { listeners[t] = fn; } });
  const beacon = vi.fn(() => true);
  vi.stubGlobal("navigator", { userAgent: opts.ua ?? "Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Mobile/15E148", languages: ["en-US"], sendBeacon: beacon });
  const fetchMock = vi.fn(fetchImpl);
  vi.stubGlobal("fetch", fetchMock);
  const signals = createBotSignals({ isShell: () => false });
  const report = createClientErrorReporter({ endpoint: "/api/observability/report", signals, enabled: () => true });
  return { report, beacon, fetchMock, listeners };
}

describe("transport (WKWebView drops sendBeacon)", () => {
  it("sends with fetch keepalive first, text/plain, and never beacons when fetch works", async () => {
    const { report, beacon, fetchMock } = setup(async () => ({ ok: true }));
    report({ message: "boom-1" });
    await Promise.resolve();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/observability/report");
    expect(init.keepalive).toBe(true);
    expect((init.headers as Record<string, string>)["Content-Type"]).toBe("text/plain;charset=UTF-8");
    expect(JSON.parse(String(init.body))).toMatchObject({ message: "boom-1", url: "/dashboard", route: "/dashboard" });
    expect(beacon).not.toHaveBeenCalled();
  });
  it("falls back to sendBeacon when fetch rejects", async () => {
    const { report, beacon } = setup(async () => { throw new Error("offline"); });
    report({ message: "boom-2" });
    await new Promise((r) => setTimeout(r, 0));
    expect(beacon).toHaveBeenCalledTimes(1);
  });
  it("never throws, even when everything throws", () => {
    vi.stubGlobal("window", { location: { pathname: "/" } });
    vi.stubGlobal("navigator", { userAgent: "x", languages: ["en"], get sendBeacon() { throw new Error("x"); } });
    vi.stubGlobal("fetch", () => { throw new Error("no fetch"); });
    const report = createClientErrorReporter({ endpoint: "/e", enabled: () => true });
    expect(() => report({ message: "m" })).not.toThrow();
  });
});

describe("noise filter", () => {
  it("sends nothing for a crawler render", () => {
    const { report, fetchMock } = setup(async () => ({ ok: true }), { ua: "Mozilla/5.0 (compatible; Googlebot/2.1)" });
    report({ message: "bot-1" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("sends nothing once the page is unloading; a bfcache restore resumes", () => {
    const { report, fetchMock, listeners } = setup(async () => ({ ok: true }));
    report({ message: "before-unload" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    listeners.pagehide();
    report({ message: "Failed to fetch" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    listeners.pageshow();
    report({ message: "after-restore" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it("drops a repeat within 5 s and caps each tab at 10 a minute", () => {
    const { report, fetchMock } = setup(async () => ({ ok: true }));
    report({ message: "same" });
    report({ message: "same" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 20; i++) report({ message: `m${i}` });
    expect(fetchMock).toHaveBeenCalledTimes(10);
  });
  it("is off outside production by default (local dev shares the production database)", () => {
    vi.stubGlobal("window", { location: { pathname: "/" }, addEventListener() {} });
    vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 Safari/604.1", languages: ["en"] });
    const fetchMock = vi.fn(async () => ({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);
    createClientErrorReporter({ endpoint: "/e" })({ message: "dev" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("ingest-route helpers", () => {
  it("parses a text/plain body as JSON, and rejects junk", async () => {
    expect(await readClientErrorBody(new Request("https://x/e", { method: "POST", body: '{"message":"m"}', headers: { "content-type": "text/plain" } }))).toEqual({ message: "m" });
    expect(await readClientErrorBody(new Request("https://x/e", { method: "POST", body: "nope" }))).toBeNull();
    expect(await readClientErrorBody(new Request("https://x/e", { method: "POST", body: "[1]" }))).toBeNull();
  });
  it("a client report is recorded, never escalated", () => {
    expect(clientReportLevel()).toBe("warning");
  });
  it("clip bounds runaway strings", () => {
    expect(clip("abcdef", 3)).toBe("abc");
    expect(clip(null, 3)).toBeNull();
  });
});
