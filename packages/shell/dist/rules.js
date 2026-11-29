// ── Hosts and navigation ────────────────────────────────────────────────────
export function isAppHost(shell, url) {
    try {
        return shell.appHosts.has(new URL(url).host);
    }
    catch {
        return false;
    }
}
/**
 * onShouldStartLoadWithRequest. iOS asks for the initial load and for every iframe too:
 *  - app hosts load in place (top frame or iframe);
 *  - non-http(s) internals (about:blank, data:, blob:, javascript:) load in place;
 *  - an iframe the web embedded (a map, a video) loads in place: it can't take over
 *    the canvas, and bouncing it to Safari breaks the window;
 *  - top-frame off-site http(s) → browser; mailto/tel/sms → OS.
 * Source: FundShift shellRules.decideNavigation.
 */
export function decideNavigation(shell, req) {
    let u;
    try {
        u = new URL(req.url);
    }
    catch {
        return "allow";
    }
    if (u.protocol === "mailto:" || u.protocol === "tel:" || u.protocol === "sms:")
        return "os";
    if (u.protocol !== "http:" && u.protocol !== "https:")
        return "allow";
    if (shell.appHosts.has(u.host))
        return "allow";
    if (req.isTopFrame === false)
        return "allow";
    return "browser";
}
/**
 * A page of ours opened in a browser sheet carries ?shell=1, so the web renders it
 * commerce-free there too (the web proxy sets the shell cookie). Others untouched.
 */
export function withShellParam(shell, url) {
    try {
        const u = new URL(url);
        if (!shell.appHosts.has(u.host))
            return url;
        u.searchParams.set(shell.shellParam, "1");
        return u.toString();
    }
    catch {
        return url;
    }
}
// ── Signed-out landings, MFA, re-mint budget ───────────────────────────────
export function matchesPath(pathname, matchers) {
    return matchers.some((m) => (typeof m === "string" ? pathname === m : m.test(pathname)));
}
/**
 * What a main-frame navigation means for the web session:
 *  - "remint": the web landed on a signed-out page (its session died: cookie expiry,
 *    a consumed one-time token reloaded, a sign-out elsewhere) → mint a fresh session;
 *    a dead native session answers 401 and the app shows its own login.
 *  - "mfa": the one-time token sent the account to two-step verification ON PURPOSE;
 *    re-minting there would loop (FundShift app/auth/token).
 * Source: FundShift isWebLoginPage + AgentShift isSignedOutPath, config-driven.
 */
export function classifyNavigation(shell, url) {
    let u;
    try {
        u = new URL(url);
    }
    catch {
        return "ok";
    }
    if (!shell.appHosts.has(u.host))
        return "offsite";
    if (matchesPath(u.pathname, shell.webSession.mfaPaths))
        return "mfa";
    if (matchesPath(u.pathname, shell.webSession.signedOutPaths))
        return "remint";
    return "ok";
}
/**
 * At most `max` re-mints per `windowMs`: a web that keeps landing on /login right after
 * a fresh token (cookies refused, clock skew) ends on the error screen with Try again /
 * Sign out, never a loop that burns the web-session rate limit. Source: FundShift.
 */
export function createRemintBudget(max = 2, windowMs = 60_000) {
    let stamps = [];
    return {
        take(now = Date.now()) {
            stamps = stamps.filter((t) => now - t < windowMs);
            if (stamps.length >= max)
                return false;
            stamps.push(now);
            return true;
        },
        reset() {
            stamps = [];
        },
    };
}
export const REUSE_MS = 50 * 60 * 1000;
export function canReuseWebSession(last, userId, now) {
    return !!last && !!userId && last.userId === userId && now - last.at >= 0 && now - last.at < REUSE_MS;
}
/** A `next` route param → the hint sent to web-session. Anything that isn't an app path → home. */
export function canvasNext(raw, home = "/dashboard") {
    return typeof raw === "string" && raw.startsWith("/") && !raw.startsWith("//") ? raw : home;
}
/**
 * window.ReactNativeWebView.postMessage(JSON.stringify(msg)) → what it is. Messages with
 * another product's prefix, or no type, are null. Unknown types with OUR prefix come
 * back as "other" so an app can extend the bridge (onMessage prop).
 */
export function parseShellMessage(shell, data) {
    let msg;
    try {
        msg = typeof data === "string" ? JSON.parse(data) : data;
    }
    catch {
        return null;
    }
    if (!msg || typeof msg !== "object")
        return null;
    const m = msg;
    const type = typeof m.type === "string" ? m.type : null;
    if (!type)
        return null;
    const b = shell.bridge;
    if (type === b.signout)
        return { kind: "signout" };
    if (type === b.subscribe)
        return { kind: "subscribe", msg: m };
    if (type === b.speech)
        return { kind: "speech", msg: m };
    if (type === (shell.onboarding?.message ?? b.onboarded))
        return { kind: "onboarded", dest: typeof m.dest === "string" ? m.dest : null };
    if (type.startsWith(`${b.prefix}:`))
        return { kind: "other", type, msg: m };
    return null;
}
/** JS injected before content loads: the flags the web's native-IAP / native-speech code reads. */
export function injectedFlagsJs(shell, opts) {
    const parts = [];
    if (opts.iap)
        parts.push(`window.${shell.bridge.iapFlag} = true;`);
    if (opts.speech)
        parts.push(`window.${shell.bridge.speechFlag} = true;`);
    if (opts.extra)
        parts.push(opts.extra);
    // The trailing `true` keeps WKWebView from warning about a non-serialisable result.
    return `${parts.join("")} true;`;
}
// ── Onboarding in the canvas (RealShift Phase 4, b385a79) ───────────────────
function pathOnly(path) {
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
export function createOnboardingTracker(onboarding) {
    let sawWizard = false;
    let done = false;
    const isWizard = (p) => !!onboarding && (p === onboarding.path || p.startsWith(`${onboarding.path}/`));
    return {
        /** A main-frame navigation on an app host. Returns the landing when this navigation finished onboarding. */
        onNavigate(path) {
            if (!onboarding || done)
                return null;
            const p = pathOnly(path);
            if (isWizard(p)) {
                sawWizard = true;
                return null;
            }
            if (sawWizard && onboarding.destinations.includes(p)) {
                done = true;
                sawWizard = false;
                return p;
            }
            return null;
        },
        /** The wizard's own message. Returns true the first time. */
        onMessage() {
            if (!onboarding || done)
                return false;
            done = true;
            sawWizard = false;
            return true;
        },
        get done() {
            return done;
        },
    };
}
export function isOnboardingPath(onboarding, path) {
    if (!onboarding)
        return false;
    const p = pathOnly(path);
    return p === onboarding.path || p.startsWith(`${onboarding.path}/`);
}
/**
 * POST web-session → what the canvas does. 401 = the native session is gone (a global
 * sign-out elsewhere revoked it): that is "signed out", not an error screen (RealShift
 * 11/8 iPad). Source: RealShift / AgentShift / FundShift canvas.tsx (identical logic).
 */
export function mintOutcome(status, body) {
    if (status === 401)
        return { kind: "signed-out" };
    if (status === 429)
        return { kind: "error", message: "too many attempts — give it a few minutes and try again" };
    if (status < 200 || status >= 300)
        return { kind: "error", message: `session handoff failed (${status})` };
    const url = body?.url;
    if (typeof url !== "string" || !url)
        return { kind: "error", message: "no session url" };
    return { kind: "url", url };
}
