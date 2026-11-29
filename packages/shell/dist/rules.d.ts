/**
 * Pure canvas-shell rules. No React Native imports: node tests and
 * @allshift/conformance run them as-is.
 *
 * Sources (most advanced wins, noted per rule):
 *  - FundShift lendshift-mobile fix/review c5548fa8 lib/shellRules.ts: the navigation
 *    decision (iframes and about:/data:/blob: load in place, mailto/tel/sms go to the OS),
 *    the re-mint budget (2 a minute), the MFA exemption, message parsing, ?shell=1.
 *  - AgentShift build2/mobile lib/canvasPaths.ts: signed-out landings, web-session reuse.
 *  - RealShift main 83a8593 lib/shellOnboarding.ts: the onboarding tracker.
 */
import type { PathMatcher, ShellConfig } from "./config.js";
export declare function isAppHost(shell: Pick<ShellConfig, "appHosts">, url: string): boolean;
export type NavDecision = 
/** Load it in the canvas. */
"allow"
/** Top-frame http(s) off-site: the system browser; the canvas never navigates away. */
 | "browser"
/** mailto:/tel:/sms: — hand to the OS. */
 | "os";
/**
 * onShouldStartLoadWithRequest. iOS asks for the initial load and for every iframe too:
 *  - app hosts load in place (top frame or iframe);
 *  - non-http(s) internals (about:blank, data:, blob:, javascript:) load in place;
 *  - an iframe the web embedded (a map, a video) loads in place: it can't take over
 *    the canvas, and bouncing it to Safari breaks the window;
 *  - top-frame off-site http(s) → browser; mailto/tel/sms → OS.
 * Source: FundShift shellRules.decideNavigation.
 */
export declare function decideNavigation(shell: Pick<ShellConfig, "appHosts">, req: {
    url: string;
    isTopFrame?: boolean;
}): NavDecision;
/**
 * A page of ours opened in a browser sheet carries ?shell=1, so the web renders it
 * commerce-free there too (the web proxy sets the shell cookie). Others untouched.
 */
export declare function withShellParam(shell: Pick<ShellConfig, "appHosts" | "shellParam">, url: string): string;
export declare function matchesPath(pathname: string, matchers: readonly PathMatcher[]): boolean;
export type NavVerdict = "remint" | "mfa" | "ok" | "offsite";
/**
 * What a main-frame navigation means for the web session:
 *  - "remint": the web landed on a signed-out page (its session died: cookie expiry,
 *    a consumed one-time token reloaded, a sign-out elsewhere) → mint a fresh session;
 *    a dead native session answers 401 and the app shows its own login.
 *  - "mfa": the one-time token sent the account to two-step verification ON PURPOSE;
 *    re-minting there would loop (FundShift app/auth/token).
 * Source: FundShift isWebLoginPage + AgentShift isSignedOutPath, config-driven.
 */
export declare function classifyNavigation(shell: Pick<ShellConfig, "appHosts" | "webSession">, url: string): NavVerdict;
/**
 * At most `max` re-mints per `windowMs`: a web that keeps landing on /login right after
 * a fresh token (cookies refused, clock skew) ends on the error screen with Try again /
 * Sign out, never a loop that burns the web-session rate limit. Source: FundShift.
 */
export declare function createRemintBudget(max?: number, windowMs?: number): {
    take(now?: number): boolean;
    reset(): void;
};
/**
 * The web session the last mint set up for THIS user, in this app process. A phone on
 * native tabs opens the canvas as a pushed screen many times an hour and web-session
 * allows ~10 mints per hour per user; the WebView keeps the cookies between screens, so
 * a pushed canvas for the SAME user loads the route directly. Never for another user,
 * never past REUSE_MS. Source: AgentShift canvasPaths.ts.
 */
export type MintRecord = {
    userId: string;
    at: number;
};
export declare const REUSE_MS: number;
export declare function canReuseWebSession(last: MintRecord | null, userId: string | null | undefined, now: number): boolean;
/** A `next` route param → the hint sent to web-session. Anything that isn't an app path → home. */
export declare function canvasNext(raw: unknown, home?: string): string;
export type ShellMessage = {
    kind: "signout";
} | {
    kind: "subscribe";
    msg: Record<string, unknown>;
} | {
    kind: "speech";
    msg: Record<string, unknown>;
} | {
    kind: "onboarded";
    dest: string | null;
} | {
    kind: "other";
    type: string;
    msg: Record<string, unknown>;
} | null;
/**
 * window.ReactNativeWebView.postMessage(JSON.stringify(msg)) → what it is. Messages with
 * another product's prefix, or no type, are null. Unknown types with OUR prefix come
 * back as "other" so an app can extend the bridge (onMessage prop).
 */
export declare function parseShellMessage(shell: Pick<ShellConfig, "bridge" | "onboarding">, data: unknown): ShellMessage;
/** JS injected before content loads: the flags the web's native-IAP / native-speech code reads. */
export declare function injectedFlagsJs(shell: Pick<ShellConfig, "bridge">, opts: {
    iap: boolean;
    speech: boolean;
    extra?: string;
}): string;
/**
 * The web wizard runs full-page in the canvas (`next=<onboarding.path>`). Arriving on
 * one of its destinations AFTER the wizard was on screen — or its `<p>:onboarded`
 * message — means done: later re-mints ask for doneNext and the WebView is left where
 * the wizard took it (no reload). A server redirect hop through a destination on the
 * way IN must not count, hence `sawWizard`. Source: RealShift canvas.tsx + shellOnboarding.ts.
 */
export declare function createOnboardingTracker(onboarding: {
    path: string;
    destinations: readonly string[];
} | null): {
    /** A main-frame navigation on an app host. Returns the landing when this navigation finished onboarding. */
    onNavigate(path: string): string | null;
    /** The wizard's own message. Returns true the first time. */
    onMessage(): boolean;
    readonly done: boolean;
};
export declare function isOnboardingPath(onboarding: {
    path: string;
} | null, path: string): boolean;
export type MintOutcome = {
    kind: "url";
    url: string;
} | {
    kind: "signed-out";
} | {
    kind: "error";
    message: string;
};
/**
 * POST web-session → what the canvas does. 401 = the native session is gone (a global
 * sign-out elsewhere revoked it): that is "signed out", not an error screen (RealShift
 * 11/8 iPad). Source: RealShift / AgentShift / FundShift canvas.tsx (identical logic).
 */
export declare function mintOutcome(status: number, body: unknown): MintOutcome;
