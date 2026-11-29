// Ported from AgentShift src/lib/native-bridges.test.ts (IAP + sign-out halves), run per product.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createBridges, PLAN_REQUIRED_EVENT, postToApp, webViewBridge } from "./bridges";
import { AGENTSHIFT, FUNDSHIFT, REALSHIFT } from "./__fixtures__/products";

const g = globalThis as unknown as { window?: Record<string, unknown> };
afterEach(() => {
  delete g.window;
  vi.unstubAllGlobals();
});

function shell(flag: string | null, value = true): string[] {
  const posted: string[] = [];
  g.window = { ReactNativeWebView: { postMessage: (s: string) => posted.push(s) }, ...(flag ? { [flag]: value } : {}) };
  return posted;
}

describe("postToApp / webViewBridge", () => {
  it("is a no-op on the server and in a browser", () => {
    expect(webViewBridge()).toBeUndefined();
    expect(postToApp({ type: "x" })).toBe(false);
    g.window = {};
    expect(postToApp({ type: "x" })).toBe(false);
  });
  it("swallows a throwing bridge", () => {
    g.window = { ReactNativeWebView: { postMessage: () => { throw new Error("dead"); } } };
    expect(postToApp({ type: "x" })).toBe(false);
  });
});

for (const cfg of [REALSHIFT, AGENTSHIFT, FUNDSHIFT]) {
  const b = createBridges(cfg);
  const pre = cfg.shell.bridgePrefix;

  describe(`${cfg.product.name} IAP bridge`, () => {
    it("is available only with the injected flag AND the WebView bridge", () => {
      expect(b.nativeIapAvailable()).toBe(false);
      shell(cfg.shell.iapFlag, false);
      expect(b.nativeIapAvailable()).toBe(false);
      shell(cfg.shell.iapFlag);
      expect(b.nativeIapAvailable()).toBe(true);
      g.window = { [cfg.shell.iapFlag]: true };
      expect(b.nativeIapAvailable()).toBe(false);
      // a sibling product's flag never opens this product's door
      shell("__XX_IAP");
      expect(b.nativeIapAvailable()).toBe(false);
    });
    it(`posts ${pre}:subscribe with both tier and plan (every shipped binary reads one of them)`, () => {
      const posted = shell(cfg.shell.iapFlag);
      expect(b.openNativeSubscribe("pro")).toBe(true);
      expect(JSON.parse(posted[0])).toEqual({ type: `${pre}:subscribe`, tier: "pro", plan: "pro" });
      expect(b.openNativeSubscribe()).toBe(true);
      expect(JSON.parse(posted[1])).toEqual({ type: `${pre}:subscribe`, tier: null, plan: null });
    });
    it("returns false (and posts nothing) without the flag", () => {
      const posted = shell(null);
      expect(b.openNativeSubscribe()).toBe(false);
      expect(posted).toHaveLength(0);
    });
    it("announcePlanRequired dispatches only inside an IAP binary", () => {
      const seen: unknown[] = [];
      const dispatchEvent = (e: CustomEvent) => seen.push(e.detail);
      vi.stubGlobal("CustomEvent", class { type: string; detail: unknown; constructor(t: string, i: { detail: unknown }) { this.type = t; this.detail = i.detail; } });
      shell(null);
      (g.window as Record<string, unknown>).dispatchEvent = dispatchEvent;
      b.announcePlanRequired("pro");
      expect(seen).toHaveLength(0);
      shell(cfg.shell.iapFlag);
      (g.window as Record<string, unknown>).dispatchEvent = dispatchEvent;
      vi.stubGlobal("window", g.window);
      b.announcePlanRequired("pro");
      expect(seen).toEqual([{ plan: "pro" }]);
      expect(PLAN_REQUIRED_EVENT).toBe("shift:plan-required");
    });
  });

  describe(`${cfg.product.name} sign-out handshake`, () => {
    it("tells the app first, then signs this session out with LOCAL scope", async () => {
      const posted = shell(null);
      const calls: string[] = [];
      const signOut = vi.fn(async (o?: { scope?: string }) => { calls.push(`signOut:${o?.scope}`); return { error: null }; });
      expect(await b.signOutEverywhere({ auth: { signOut } })).toBe(true);
      expect(JSON.parse(posted[0])).toEqual({ type: `${pre}:signout` });
      expect(calls).toEqual(["signOut:local"]);
    });
    it("in a browser it just signs out locally", async () => {
      expect(b.notifyShellSignOut()).toBe(false);
      const signOut = vi.fn(async () => ({ error: null }));
      expect(await b.signOutEverywhere({ auth: { signOut } })).toBe(false);
      expect(signOut).toHaveBeenCalledWith({ scope: "local" });
    });
    it("a failing sign-out never throws", async () => {
      const signOut = vi.fn(async () => { throw new Error("offline"); });
      await expect(b.signOutEverywhere({ auth: { signOut } })).resolves.toBe(false);
    });
  });
}

describe("nativePlanFor — only ever names the plans the app sells", () => {
  it("AgentShift sells solo and pro, never team or brokerage", () => {
    const b = createBridges(AGENTSHIFT);
    expect(b.nativePlanFor("solo")).toBe("solo");
    expect(b.nativePlanFor("pro")).toBe("pro");
    expect(b.nativePlanFor("team")).toBeNull();
    expect(b.nativePlanFor("brokerage")).toBeNull();
    expect(b.nativePlanFor(undefined)).toBeNull();
  });
  it("FundShift sells starter, pro, elite — never branch or enterprise", () => {
    const b = createBridges(FUNDSHIFT);
    expect(b.nativePlanFor("elite")).toBe("elite");
    expect(b.nativePlanFor("branch")).toBeNull();
  });
});
