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

// ── Hosts and navigation ────────────────────────────────────────────────────

export function isAppHost(shell: Pick<ShellConfig, "appHosts">, url: string): boolean {
  try {
    return shell.appHosts.has(new URL(url).host);
  } catch {
    return false;
  }
}

export type NavDecision =
  /** Load it in the canvas. */
  | "allow"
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
export function decideNavigation(shell: Pick<ShellConfig, "appHosts">, req: { url: string; isTopFrame?: boolean }): NavDecision {
  let u: URL;
  try {
    u = new URL(req.url);
  } catch {
    return "allow";
  }
  if (u.protocol === "mailto:" || u.protocol === "tel:" || u.protocol === "sms:") return "os";
  if (u.protocol !== "http:" && u.protocol !== "https:") return "allow";
  if (shell.appHosts.has(u.host)) return "allow";
  if (req.isTopFrame === false) return "allow";
  return "browser";
}

/**
 * A page of ours opened in a browser sheet carries ?shell=1, so the web renders it
 * commerce-free there too (the web proxy sets the shell cookie). Others untouched.
 */
export function withShellParam(shell: Pick<ShellConfig, "appHosts" | "shellParam">, url: string): string {
  try {
    const u = new URL(url);
    if (!shell.appHosts.has(u.host)) return url;
    u.searchParams.set(shell.shellParam, "1");
    return u.toString();
  } catch {
    return url;
  }
}

// ── Signed-out landings, MFA, re-mint budget ───────────────────────────────

export function matchesPath(pathname: string, matchers: readonly PathMatcher[]): boolean {
  return matchers.some((m) => (typeof m === "string" ? pathname === m : m.test(pathname)));
}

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
export function classifyNavigation(shell: Pick<ShellConfig, "appHosts" | "webSession">, url: string): NavVerdict {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return "ok";
  }
  if (!shell.appHosts.has(u.host)) return "offsite";
  if (matchesPath(u.pathname, shell.webSession.mfaPaths)) return "mfa";
  if (matchesPath(u.pathname, shell.webSession.signedOutPaths)) return "remint";
  return "ok";
}

/**
 * At most `max` re-mints per `windowMs`: a web that keeps landing on /login right after
 * a fresh token (cookies refused, clock skew) ends on the error screen with Try again /
 * Sign out, never a loop that burns the web-session rate limit. Source: FundShift.
 */
export function createRemintBudget(max = 2, windowMs = 60_000) {
  let stamps: number[] = [];
  return {
    take(now: number = Date.now()): boolean {
      stamps = stamps.filter((t) => now - t < windowMs);
      if (stamps.length >= max) return false;
      stamps.push(now);
      return true;
    },
    reset() {
      stamps = [];
    },
  };
}

/**
 * The web session the last mint set up for THIS user, in this app process. A phone on
 * native tabs opens the canvas as a pushed screen many times an hour and web-session
 * allows ~10 mints per hour per user; the WebView keeps the cookies between screens, so
 * a pushed canvas for the SAME user loads the route directly. Never for another user,
 * never past REUSE_MS. Source: AgentShift canvasPaths.ts.
 */
export type MintRecord = { userId: string; at: number };
export const REUSE_MS = 50 * 60 * 1000;

export function canReuseWebSession(last: MintRecord | null, userId: string | null | undefined, now: number): boolean {
  return !!last && !!userId && last.userId === userId && now - last.at >= 0 && now - last.at < REUSE_MS;
}

/** A `next` route param → the hint sent to web-session. Anything that isn't an app path → home. */
export function canvasNext(raw: unknown, home = "/dashboard"): string {
  return typeof raw === "string" && raw.startsWith("/") && !raw.startsWith("//") ? raw : home;
}

// ── Web → native messages ───────────────────────────────────────────────────

export type ShellMessage =
  | { kind: "signout" }
  | { kind: "subscribe"; msg: Record<string, unknown> }
  | { kind: "speech"; msg: Record<string, unknown> }
  | { kind: "onboarded"; dest: string | null }
  | { kind: "other"; type: string; msg: Record<string, unknown> }
  | null;

/**
 * window.ReactNativeWebView.postMessage(JSON.stringify(msg)) → what it is. Messages with
 * another product's prefix, or no type, are null. Unknown types with OUR prefix come
 * back as "other" so an app can extend the bridge (onMessage prop).
 */
export function parseShellMessage(shell: Pick<ShellConfig, "bridge" | "onboarding">, data: unknown): ShellMessage {
  let msg: unknown;
  try {
    msg = typeof data === "string" ? JSON.parse(data) : data;
  } catch {
    return null;
  }
  if (!msg || typeof msg !== "object") return null;
  const m = msg as Record<string, unknown>;
  const type = typeof m.type === "string" ? m.type : null;
  if (!type) return null;
  const b = shell.bridge;
  if (type === b.signout) return { kind: "signout" };
  if (type === b.subscribe) return { kind: "subscribe", msg: m };
  if (type === b.speech) return { kind: "speech", msg: m };
  if (type === (shell.onboarding?.message ?? b.onboarded)) return { kind: "onboarded", dest: typeof m.dest === "string" ? m.dest : null };
  if (type.startsWith(`${b.prefix}:`)) return { kind: "other", type, msg: m };
  return null;
}

/** JS injected before content loads: the flags the web's native-IAP / native-speech code reads. */
export function injectedFlagsJs(shell: Pick<ShellConfig, "bridge">, opts: { iap: boolean; speech: boolean; extra?: string }): string {
  const parts: string[] = [];
  if (opts.iap) parts.push(`window.${shell.bridge.iapFlag} = true;`);
  if (opts.speech) parts.push(`window.${shell.bridge.speechFlag} = true;`);
  if (opts.extra) parts.push(opts.extra);
  // The trailing `true` keeps WKWebView from warning about a non-serialisable result.
  return `${parts.join("")} true;`;
}

// ── Onboarding in the canvas (RealShift Phase 4, b385a79) ───────────────────

function pathOnly(path: string): string {
  const p = (path ?? "").split(/[?#]/)[0] || "/";
  return p.length > 1 ? p.replace(/\/+$/, "") : p;
}

/**
 * The web wizard runs full-page in the canvas (`next=<onboarding.path>`). Arriving on
 * one of its destinations AFTER the wizard was on screen — or its `<p>:onboarded`
 * message — means done: later re-mints ask for doneNext and the WebView is left where
 * the wizard took it (no reload). A server redirect hop through a destination on the
 * way IN must not count, hence `sawWizard`. Source: RealShift canvas.tsx + shellOnboarding.ts.
 */
export function createOnboardingTracker(onboarding: { path: string; destinations: readonly string[] } | null) {
  let sawWizard = false;
  let done = false;
  const isWizard = (p: string) => !!onboarding && (p === onboarding.path || p.startsWith(`${onboarding.path}/`));
  return {
    /** A main-frame navigation on an app host. Returns the landing when this navigation finished onboarding. */
    onNavigate(path: string): string | null {
      if (!onboarding || done) return null;
      const p = pathOnly(path);
      if (isWizard(p)) { sawWizard = true; return null; }
      if (sawWizard && onboarding.destinations.includes(p)) { done = true; sawWizard = false; return p; }
      return null;
    },
    /** The wizard's own message. Returns true the first time. */
    onMessage(): boolean {
      if (!onboarding || done) return false;
      done = true;
      sawWizard = false;
      return true;
    },
    get done() {
      return done;
    },
  };
}

export function isOnboardingPath(onboarding: { path: string } | null, path: string): boolean {
  if (!onboarding) return false;
  const p = pathOnly(path);
  return p === onboarding.path || p.startsWith(`${onboarding.path}/`);
}

// ── Mint responses ──────────────────────────────────────────────────────────

export type MintOutcome =
  | { kind: "url"; url: string }
  | { kind: "signed-out" }
  | { kind: "error"; message: string };

/**
 * POST web-session → what the canvas does. 401 = the native session is gone (a global
 * sign-out elsewhere revoked it): that is "signed out", not an error screen (RealShift
 * 11/8 iPad). Source: RealShift / AgentShift / FundShift canvas.tsx (identical logic).
 */
export function mintOutcome(status: number, body: unknown): MintOutcome {
  if (status === 401) return { kind: "signed-out" };
  if (status === 429) return { kind: "error", message: "too many attempts — give it a few minutes and try again" };
  if (status < 200 || status >= 300) return { kind: "error", message: `session handoff failed (${status})` };
  const url = (body as { url?: unknown } | null)?.url;
  if (typeof url !== "string" || !url) return { kind: "error", message: "no session url" };
  return { kind: "url", url };
}
