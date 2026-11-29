import { PlatformConfig } from './config.cjs';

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

/** An Apple WKWebView (iPad-as-Mac included): AppleWebKit with no "Safari/" token, and not a real iOS browser. */
declare function isAppleWebViewUA(ua: string | null | undefined): boolean;
/** An Android System WebView: the UA carries "; wv)". */
declare function isAndroidWebViewUA(ua: string | null | undefined): boolean;
interface Shell {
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
    isShellRequest(h: Headers | {
        get(name: string): string | null;
    }, cookie?: string | null): boolean;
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
declare function shellAppRule(productName: string): string;
/** Build the product's shell detector from its platform config. */
declare function createShell(config: Pick<PlatformConfig, "shell" | "product">): Shell;

export { type Shell, createShell, isAndroidWebViewUA, isAppleWebViewUA, shellAppRule };
