// Ported from AgentShift src/lib/native-shell.test.ts + RealShift lib/__tests__/shell.test.ts,
// run for every product's config.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createShell, isAndroidWebViewUA, isAppleWebViewUA, shellAppRule } from "./shell";
import { AGENTSHIFT, FUNDSHIFT, REALSHIFT } from "./__fixtures__/products";

const MAC_WKWEBVIEW = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
const IPHONE_WKWEBVIEW = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
const ANDROID_WEBVIEW = "Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/118.0 Mobile Safari/537.36";
const IPAD_SAFARI = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15";
const IPHONE_SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const IPHONE_CHROME = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/118.0 Mobile/15E148 Safari/604.1";
const IPHONE_FIREFOX = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/118.0 Mobile/15E148";
const IPHONE_EDGE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) EdgiOS/118.0 Mobile/15E148";
const ANDROID_CHROME = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/118.0 Mobile Safari/537.36";
const DESKTOP_CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
const IPAD_UA_SAFARI = "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const REAL_BROWSERS = [IPAD_SAFARI, IPHONE_SAFARI, IPHONE_CHROME, IPHONE_FIREFOX, IPHONE_EDGE, ANDROID_CHROME, DESKTOP_CHROME, IPAD_UA_SAFARI];

afterEach(() => vi.unstubAllGlobals());

describe("Apple / Android WebView tells (product-independent)", () => {
  it("AppleWebKit without Safari/ is an Apple WebView — iPad-as-Mac included", () => {
    expect(isAppleWebViewUA(MAC_WKWEBVIEW)).toBe(true);
    expect(isAppleWebViewUA(IPHONE_WKWEBVIEW)).toBe(true);
  });
  it("never flags a real browser, including Chrome, Firefox (FxiOS) and Edge on iOS", () => {
    for (const ua of REAL_BROWSERS) expect(isAppleWebViewUA(ua), ua).toBe(false);
    expect(isAppleWebViewUA(null)).toBe(false);
  });
  it("Android WebView carries '; wv)'", () => {
    expect(isAndroidWebViewUA(ANDROID_WEBVIEW)).toBe(true);
    expect(isAndroidWebViewUA(ANDROID_CHROME)).toBe(false);
  });
});

for (const cfg of [REALSHIFT, AGENTSHIFT, FUNDSHIFT]) {
  const shell = createShell(cfg);
  const token = cfg.shell.uaToken;
  const cookie = cfg.shell.cookie;
  const RN_FETCH = `${cfg.product.name}/20 CFNetwork/1498.700.2 Darwin/23.6.0`;

  describe(`${cfg.product.name} shell`, () => {
    it("isNativeShellUA is the strict '<token>/' contract", () => {
      expect(shell.isNativeShellUA(`${MAC_WKWEBVIEW} ${token}/1.1.0`)).toBe(true);
      expect(shell.isNativeShellUA(`${ANDROID_CHROME} ${token}/1.0`)).toBe(true);
      expect(shell.isNativeShellUA(`Mozilla/5.0 ${token}`)).toBe(false);
      expect(shell.isNativeShellUA(IPHONE_SAFARI)).toBe(false);
      expect(shell.isNativeShellUA(null)).toBe(false);
    });
    it("isShellUA: the token, an Apple WebView, or an Android WebView", () => {
      expect(shell.isShellUA(`${ANDROID_CHROME} ${token}/1.0`)).toBe(true);
      expect(shell.isShellUA(MAC_WKWEBVIEW)).toBe(true);
      expect(shell.isShellUA(ANDROID_WEBVIEW)).toBe(true);
      for (const ua of REAL_BROWSERS) expect(shell.isShellUA(ua), ua).toBe(false);
      expect(shell.isShellUA("")).toBe(false);
    });
    it("does not flag the native app's own fetch UA (that path uses the header)", () => {
      expect(shell.isShellUA(RN_FETCH)).toBe(false);
    });
    it("isShellRequest: header, UA, or the product's cookie (exact name, value 1)", () => {
      expect(shell.isShellRequest(new Headers({ "user-agent": RN_FETCH, "x-shift-shell": "ios" }))).toBe(true);
      expect(shell.isShellRequest(new Headers({ "user-agent": RN_FETCH }))).toBe(false);
      expect(shell.isShellRequest(new Headers({ "user-agent": MAC_WKWEBVIEW }))).toBe(true);
      expect(shell.isShellRequest(new Headers({ "user-agent": IPHONE_SAFARI, cookie: `a=b; ${cookie}=1; c=d` }))).toBe(true);
      expect(shell.isShellRequest(new Headers({ "user-agent": IPHONE_SAFARI, cookie: `${cookie}=1` }))).toBe(true);
      expect(shell.isShellRequest(new Headers({ "user-agent": IPHONE_SAFARI, cookie: `x${cookie}=1` }))).toBe(false);
      expect(shell.isShellRequest(new Headers({ "user-agent": IPHONE_SAFARI, cookie: `${cookie}=0` }))).toBe(false);
      expect(shell.isShellRequest(new Headers({ "user-agent": IPHONE_SAFARI, cookie: `${cookie}=10` }))).toBe(false);
      expect(shell.isShellRequest(new Headers({ "user-agent": DESKTOP_CHROME }), `${cookie}=1`)).toBe(true);
      expect(shell.isShellRequest(new Headers({ "user-agent": DESKTOP_CHROME }), null)).toBe(false);
      // A plain-object header bag (a Node server's adapter) works too.
      expect(shell.isShellRequest({ get: (n: string) => (n === "x-shift-shell" ? "android" : null) })).toBe(true);
    });

    it("stampScript mirrors every tell and stamps the product's attribute", () => {
      const run = (ua: string, c = "", bridge = false) => {
        let stamped = false;
        const documentElement = { setAttribute: (k: string, v: string) => { if (k === cfg.shell.attr && v === "1") stamped = true; } };
        const fn = new Function("navigator", "document", "window", shell.stampScript);
        fn({ userAgent: ua }, { documentElement, cookie: c }, bridge ? { ReactNativeWebView: {} } : {});
        return stamped;
      };
      expect(run(`${MAC_WKWEBVIEW} ${token}/1.0`)).toBe(true);
      expect(run(MAC_WKWEBVIEW)).toBe(true);
      expect(run(ANDROID_WEBVIEW)).toBe(true);
      expect(run(IPHONE_SAFARI, "", true)).toBe(true);
      expect(run(IPHONE_SAFARI, `foo=1; ${cookie}=1`)).toBe(true);
      expect(run(IPHONE_SAFARI, `x${cookie}=1`)).toBe(false);
      for (const ua of REAL_BROWSERS) expect(run(ua), ua).toBe(false);
      const fn = new Function("navigator", "document", "window", shell.stampScript);
      expect(() => fn(undefined, undefined, undefined)).not.toThrow();
    });

    it("detectShellClient: false on the server; the stamp, the RN bridge, the cookie or the UA in a browser", () => {
      expect(shell.detectShellClient()).toBe(false);
      const page = (opts: { ua?: string; cookie?: string; stamped?: boolean; bridge?: boolean }) => {
        const attrs: Record<string, string> = opts.stamped ? { [cfg.shell.attr]: "1" } : {};
        vi.stubGlobal("window", opts.bridge ? { ReactNativeWebView: { postMessage() {} } } : {});
        vi.stubGlobal("document", { documentElement: { dataset: {}, getAttribute: (k: string) => attrs[k] ?? null }, cookie: opts.cookie ?? "" });
        vi.stubGlobal("navigator", { userAgent: opts.ua ?? IPHONE_SAFARI });
        return shell.detectShellClient();
      };
      expect(page({})).toBe(false);
      expect(page({ stamped: true })).toBe(true);
      expect(page({ bridge: true })).toBe(true);
      expect(page({ cookie: `${cookie}=1` })).toBe(true);
      expect(page({ ua: MAC_WKWEBVIEW })).toBe(true);
    });

    it("the app rule names the product and every forbidden word, and overrides everything above", () => {
      expect(shell.appRule).toContain(`inside the ${cfg.product.name} mobile app`);
      expect(shell.appRule).toMatch(/^\n\nAPP RULE \(overrides everything above\)/);
      for (const w of ["plan", "tier", "pricing", "price", "upgrade", "subscription", "billing", "Stripe"]) expect(shell.appRule).toContain(w);
      expect(shell.appRule).toContain("Never suggest opening Settings or the website");
    });
  });
}

describe("shellAppRule", () => {
  it("is RealShift's 3fbf9d0 text with the product name", () => {
    expect(shellAppRule("RealShift")).toBe(
      "\n\nAPP RULE (overrides everything above): the user is inside the RealShift mobile app. Do not use the words plan, tier, pricing, price, cost, upgrade, subscription, billing, or Stripe, and never say where anything can be bought. If the user asks about any of those, reply only: \"That is not something I can help with in the app.\" then offer what you can do for them. If something is not available to this account, say only that it is not included in their account. Never suggest opening Settings or the website for it.",
    );
  });
});
