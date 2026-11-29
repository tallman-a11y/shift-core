/**
 * Store-shell detection (App Store 3.1.1 / 3.1.3(f), Play payments policy).
 *
 * Source: AgentShift origin/main src/lib/native-shell.ts (97fca41), the most advanced of
 * the three copies: RealShift apps/web/lib/shell.ts (83a8593) + the real Firefox-iOS
 * casing "FxiOS" (RealShift only matched "FxIOS", so Firefox on iOS read as the shell)
 * + a `document` guard. FundShift's configurable <html> attribute (data-native-shell)
 * is a config field. SHELL_APP_RULE is RealShift 3fbf9d0 (shared by /api/chat and
 * /api/companion), built from the product name.
 *
 * Every Shift iPad/iPhone app IS the product's web canvas inside a WKWebView, so every
 * price, plan, "upgrade" and Stripe surface the web renders is rendered inside the App
 * Store build too (RealShift 1.1.0 rejection, 2026-10-07, Guideline 3.1.1). Inside the
 * shell nothing may sell, quote a price, name a plan or tier, mention billing,
 * subscriptions or Stripe, or say where anything can be bought. Not even "on the web".
 *
 * Tells, any one is enough:
 *   1. The native shell appends "<Product>App/<ver>" to the WebView UA.
 *   2. The native app sends `x-shift-shell` on every API call.
 *   3. A page opened from the app with ?shell=1 gets the `<xx>_shell` cookie (proxy).
 *   4. Apple WebViews never carry the "Safari/" token (Safari and every real browser
 *      do); Android WebViews carry "; wv)".
 *
 * ⛔ Never match /iPad|iPhone/ to detect the shell: iPadOS WKWebView presents a
 * MACINTOSH UA (Apple WebView law #1), and a real iPhone Safari is not the app.
 *
 * Pure and framework-free: works in a Next route handler, the Next proxy (edge), a
 * plain Node server and the browser.
 */
import type { PlatformConfig } from "./config";

/** Real iOS browsers that use WebKit without "Safari/": Chrome "CriOS", Firefox "FxiOS" (also seen "FxIOS"), Edge "EdgiOS". */
const IOS_BROWSERS = /CriOS|FxiOS|FxIOS|EdgiOS/;

/** An Apple WKWebView (iPad-as-Mac included): AppleWebKit with no "Safari/" token, and not a real iOS browser. */
export function isAppleWebViewUA(ua: string | null | undefined): boolean {
  if (!ua) return false;
  return /AppleWebKit/.test(ua) && !/Safari\//.test(ua) && !IOS_BROWSERS.test(ua);
}

/** An Android System WebView: the UA carries "; wv)". */
export function isAndroidWebViewUA(ua: string | null | undefined): boolean {
  return !!ua && /; wv\)/.test(ua);
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export interface Shell {
  /** The product's UA token, e.g. "RealShiftApp". */
  readonly uaToken: string;
  readonly header: string;
  readonly cookie: string;
  readonly attr: string;
  /** The strict contract the native app guarantees: "<token>/<ver>" in the UA. */
  isNativeShellUA(ua: string | null | undefined): boolean;
  /** Every UA tell: the token, an Android WebView, or an Apple WebView. */
  isShellUA(ua: string | null | undefined): boolean;
  /** Request-level tell for route handlers, the proxy and plain Node servers: header, UA, or cookie. */
  isShellRequest(h: Headers | { get(name: string): string | null }, cookie?: string | null): boolean;
  /** Client-side tell. Safe to call during render on the server (returns false). */
  detectShellClient(): boolean;
  /** Inline pre-hydration script: stamps <html {attr}="1"> so CSS and client code agree before first paint. */
  readonly stampScript: string;
  /** System block pushed LAST on every model call made from inside the shell. */
  readonly appRule: string;
}

/**
 * The APP RULE (RealShift 3fbf9d0): pushed LAST — after the cached static prompt and the
 * per-user context — on every Shift model call made from inside the store shell
 * (/api/chat, /api/companion, the concierge, any AI route). Tool copy may still name a
 * plan on the web; this overrides it for shell requests.
 */
export function shellAppRule(productName: string): string {
  return (
    `\n\nAPP RULE (overrides everything above): the user is inside the ${productName} mobile app. ` +
    "Do not use the words plan, tier, pricing, price, cost, upgrade, subscription, billing, or Stripe, and never say where anything can be bought. " +
    "If the user asks about any of those, reply only: \"That is not something I can help with in the app.\" then offer what you can do for them. " +
    "If something is not available to this account, say only that it is not included in their account. " +
    "Never suggest opening Settings or the website for it."
  );
}

/** Build the product's shell detector from its platform config. */
export function createShell(config: Pick<PlatformConfig, "shell" | "product">): Shell {
  const { uaToken, header, cookie, attr } = config.shell;
  const tokenRe = new RegExp(`${escapeRe(uaToken)}/`);
  const cookieRe = new RegExp(`(?:^|;\\s*)${escapeRe(cookie)}=1(?:;|$)`);

  const isShellUA = (ua: string | null | undefined): boolean => {
    if (!ua) return false;
    if (ua.includes(uaToken)) return true;
    if (isAndroidWebViewUA(ua)) return true;
    return isAppleWebViewUA(ua);
  };

  const stampScript =
    `(function(){try{var u=navigator.userAgent||"";` +
    `var s=u.indexOf(${JSON.stringify(uaToken)})>-1` +
    `||/(?:^|;\\s*)${escapeRe(cookie)}=1(?:;|$)/.test(document.cookie||"")` +
    `||/; wv\\)/.test(u)` +
    `||("ReactNativeWebView" in window)` +
    `||(/AppleWebKit/.test(u)&&!/Safari\\//.test(u)&&!/CriOS|FxiOS|FxIOS|EdgiOS/.test(u));` +
    `if(s){document.documentElement.setAttribute(${JSON.stringify(attr)},"1");}}catch(e){}})();`;

  const datasetKey = attr.replace(/^data-/, "").replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase());

  return {
    uaToken,
    header,
    cookie,
    attr,
    isNativeShellUA: (ua) => !!ua && tokenRe.test(ua),
    isShellUA,
    isShellRequest(h, cookieArg) {
      if (h.get(header)) return true;
      if (isShellUA(h.get("user-agent"))) return true;
      const c = cookieArg ?? h.get("cookie");
      return !!c && cookieRe.test(c);
    },
    detectShellClient() {
      if (typeof window === "undefined" || typeof document === "undefined") return false;
      try {
        const el = document.documentElement;
        if (el?.dataset?.[datasetKey] || el?.getAttribute?.(attr)) return true;
        // react-native-webview injects this bridge object into every page it hosts.
        if ("ReactNativeWebView" in window) return true;
        if (cookieRe.test(document.cookie || "")) return true;
        return isShellUA(navigator.userAgent);
      } catch {
        return false;
      }
    },
    stampScript,
    appRule: shellAppRule(config.product.name),
  };
}
