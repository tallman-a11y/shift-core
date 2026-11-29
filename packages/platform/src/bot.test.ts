// Ported from RealShift lib/__tests__/botSignals.test.ts (shell exempt first, 5a33ba9) and
// AgentShift build2/infra src/lib/botSignals.test.ts + client-hangup.test.ts.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createBotSignals, isBotUserAgent, isClientHangup } from "./bot";
import { createShell } from "./shell";
import { REALSHIFT } from "./__fixtures__/products";

const SHELL_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 RealShiftApp/1.1.1";
const SAFARI_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";

type Stub = { ua: string; outer?: [number, number]; stamped?: boolean; webdriver?: boolean; languages?: string[]; plugins?: number };
function install({ ua, outer = [1200, 800], stamped, webdriver = false, languages = ["en-US"], plugins = 3 }: Stub) {
  vi.stubGlobal("navigator", { userAgent: ua, webdriver, languages, plugins: { length: plugins } });
  vi.stubGlobal("document", { documentElement: { dataset: stamped ? { shell: "1" } : {}, getAttribute: () => null }, cookie: "" });
  vi.stubGlobal("window", { outerWidth: outer[0], outerHeight: outer[1], addEventListener() {} });
}
const signals = () => createBotSignals({ isShell: createShell(REALSHIFT).detectShellClient });

afterEach(() => vi.unstubAllGlobals());

describe("isLikelyBot — the app shell is never a bot (checked FIRST)", () => {
  it("treats the iOS shell as a person even with a zero-size outer window (WKWebView)", () => {
    install({ ua: SHELL_UA, outer: [0, 0] });
    expect(signals().isLikelyBot()).toBe(false);
  });
  it("treats a page stamped data-shell as a person", () => {
    install({ ua: SAFARI_UA, outer: [0, 0], stamped: true });
    expect(signals().isLikelyBot()).toBe(false);
  });
  it("the shell wins even over rules that would otherwise fire (no languages, zero plugins)", () => {
    install({ ua: SHELL_UA, languages: [], plugins: 0, outer: [0, 0] });
    expect(signals().isLikelyBot()).toBe(false);
  });
  it("still flags a zero-size window in a normal browser", () => {
    install({ ua: SAFARI_UA, outer: [0, 0] });
    expect(signals().isLikelyBot()).toBe(true);
  });
  it("flags crawler UAs, webdriver, headless desktop Chrome and empty languages", () => {
    install({ ua: "Mozilla/5.0 (compatible; Googlebot/2.1)" });
    expect(signals().isLikelyBot()).toBe(true);
    install({ ua: "facebookexternalhit/1.1" });
    expect(signals().isLikelyBot()).toBe(true);
    install({ ua: "Mozilla/5.0 Chrome/131.0", webdriver: true });
    expect(signals().isLikelyBot()).toBe(true);
    install({ ua: "Mozilla/5.0 (X11; Linux x86_64) Chrome/131.0 Safari/537.36", plugins: 0 });
    expect(signals().isLikelyBot()).toBe(true);
    install({ ua: SAFARI_UA, languages: [] });
    expect(signals().isLikelyBot()).toBe(true);
  });
  it("lets a normal phone browser through, and caches per page load", () => {
    install({ ua: SAFARI_UA, outer: [390, 844] });
    const s = signals();
    expect(s.isLikelyBot()).toBe(false);
    install({ ua: "Googlebot" });
    expect(s.isLikelyBot()).toBe(false); // cached
    s.reset();
    expect(s.isLikelyBot()).toBe(true);
  });
  it("is a bot on the server (no window)", () => {
    expect(signals().isLikelyBot()).toBe(true);
  });
});

describe("isUnloading", () => {
  it("flips on pagehide and back on a bfcache pageshow", () => {
    const listeners: Record<string, () => void> = {};
    vi.stubGlobal("window", { addEventListener: (t: string, fn: () => void) => { listeners[t] = fn; } });
    const s = signals();
    expect(s.isUnloading()).toBe(false);
    listeners.pagehide();
    expect(s.isUnloading()).toBe(true);
    listeners.pageshow();
    expect(s.isUnloading()).toBe(false);
  });
});

describe("server side", () => {
  it("isBotUserAgent: crawlers, monitors and a missing UA; never a real browser or the app", () => {
    expect(isBotUserAgent(null)).toBe(true);
    expect(isBotUserAgent("UptimeRobot/2.0")).toBe(true);
    expect(isBotUserAgent("python-requests/2.31")).toBe(true);
    expect(isBotUserAgent(SAFARI_UA)).toBe(false);
    expect(isBotUserAgent(SHELL_UA)).toBe(false);
  });
  it("isClientHangup: drops a client abort and a reset socket, keeps every real failure", () => {
    expect(isClientHangup(new Error("aborted"))).toBe(true);
    expect(isClientHangup(Object.assign(new Error("socket hang up"), { code: "ECONNRESET" }))).toBe(true);
    expect(isClientHangup({ code: "ECONNABORTED" })).toBe(true);
    expect(isClientHangup(new Error('relation "x" does not exist'))).toBe(false);
    expect(isClientHangup(new Error("Request aborted by the upstream model"))).toBe(false);
    expect(isClientHangup(null)).toBe(false);
  });
});
