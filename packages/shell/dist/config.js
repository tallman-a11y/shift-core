/**
 * defineShell: the one place a Shift iOS/Android app states what makes it THAT
 * product. Everything else in @allshift/shell reads the resolved config.
 *
 * Pure: no React Native imports, so the config can be built and validated in
 * node (vitest, @allshift/conformance) as well as in the app.
 *
 * The bridge names are DERIVED from one prefix, because every product already
 * follows the same pattern (RealShift "rs", AgentShift "as", FundShift "fs"):
 *   web → app   {type:"<p>:signout"} {type:"<p>:subscribe"} {type:"<p>:speech"} {type:"<p>:onboarded"}
 *   app → web   window.__<P>_IAP = true, window.__<P>_SPEECH = true, window.__<p>Speech(evt)
 *   in-app      DeviceEventEmitter "<p>:iap"
 */
export const DEFAULT_THEME = {
    bg: "#080c14",
    surface: "#0f1623",
    border: "rgba(255,255,255,0.08)",
    accent: "#0ea5b0",
    onAccent: "#04211d",
    text: "#f1f5f9",
    textMuted: "#94a3b8",
    danger: "#f87171",
};
export class ShellConfigError extends Error {
    problems;
    constructor(problems) {
        super(`defineShell: ${problems.join("; ")}`);
        this.name = "ShellConfigError";
        this.problems = problems;
    }
}
const LOCAL_RE = /localhost|127\.0\.0\.1|0\.0\.0\.0|10\.0\.2\.2/;
/**
 * The API origin the app talks to. In a dev bundle the override (or localhost) wins;
 * in a release bundle a localhost override is ignored and prod is used — `eas update`
 * reads .env too, and RealShift once shipped a production OTA pointing at localhost
 * (source: AgentShift build2/mobile lib/api.ts, from RealShift).
 */
export function resolveApiUrl(prod, override, dev) {
    const raw = override?.trim() || null;
    const strip = (u) => u.replace(/\/+$/, "");
    if (dev)
        return strip(raw ?? prod);
    if (!raw || LOCAL_RE.test(raw))
        return strip(prod);
    return strip(raw);
}
/** Derive every bridge name from the prefix (see the header comment). */
export function bridgeNames(prefix) {
    const P = prefix.toUpperCase();
    return {
        prefix,
        signout: `${prefix}:signout`,
        subscribe: `${prefix}:subscribe`,
        speech: `${prefix}:speech`,
        onboarded: `${prefix}:onboarded`,
        iapEvent: `${prefix}:iap`,
        iapFlag: `__${P}_IAP`,
        speechFlag: `__${P}_SPEECH`,
        speechCallback: `__${prefix}Speech`,
    };
}
function hostOf(url) {
    try {
        return new URL(url).host;
    }
    catch {
        return null;
    }
}
function isHttps(url) {
    try {
        return new URL(url).protocol === "https:";
    }
    catch {
        return false;
    }
}
function isDevBundle() {
    return typeof __DEV__ !== "undefined" && !!__DEV__;
}
/** Validate and resolve. Throws ShellConfigError listing EVERY problem at once. */
export function defineShell(input, opts = {}) {
    const problems = [];
    const need = (ok, msg) => { if (!ok)
        problems.push(msg); };
    need(input.productName?.trim(), "productName is required");
    need(isHttps(input.webBaseUrl), "webBaseUrl must be an https URL");
    need(/^[A-Za-z][A-Za-z0-9]*$/.test(input.shellUaToken ?? ""), "shellUaToken must be one word, letters and digits (\"RealShiftApp\")");
    need(/^[a-z]{2,4}$/.test(input.bridgePrefix ?? ""), "bridgePrefix must be 2-4 lowercase letters (\"rs\")");
    need(/^[a-z][a-z0-9+.-]*$/.test(input.deepLinkScheme ?? ""), "deepLinkScheme must be a URL scheme (\"realshift\")");
    need(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(input.supportEmail ?? ""), "supportEmail must be an email address");
    need(isHttps(input.termsUrl), "termsUrl must be an https URL (App Review 3.1.2 / 5.1.1)");
    need(isHttps(input.privacyUrl), "privacyUrl must be an https URL (App Review 5.1.1(i))");
    need(input.shellCookie?.trim(), "shellCookie is required (the web's shell cookie name)");
    need(typeof input.phoneDuo === "boolean", "phoneDuo must be true or false");
    need(Array.isArray(input.appHosts), "appHosts must be a list of hosts");
    for (const h of input.appHosts ?? [])
        need(/^[a-z0-9.-]+(:\d+)?$/i.test(h) && !h.includes("/"), `appHosts: "${h}" is not a bare host`);
    need(input.auth && typeof input.auth.getAccessToken === "function" && typeof input.auth.getUserId === "function" && typeof input.auth.signOutLocal === "function", "auth must provide getAccessToken, getUserId and signOutLocal (use supabaseAuth(supabase))");
    const iapIn = input.iap;
    if (iapIn) {
        need(iapIn.verifyPath?.startsWith("/"), "iap.verifyPath must be an /api path");
        need(Array.isArray(iapIn.plans) && iapIn.plans.length > 0, "iap.plans must list at least one plan");
        const skus = new Set();
        for (const p of iapIn.plans ?? []) {
            need(/^[a-z0-9]+(\.[a-z0-9_-]+)+$/i.test(p.sku), `iap.plans: "${p.sku}" is not an App Store product id`);
            need(!skus.has(p.sku), `iap.plans: duplicate product id "${p.sku}"`);
            skus.add(p.sku);
            need(p.interval === "month" || p.interval === "year", `iap.plans: "${p.sku}" interval must be month or year`);
            need(iapIn.planLabels?.[p.tier], `iap.planLabels is missing "${p.tier}"`);
            need(typeof iapIn.planRank?.[p.tier] === "number", `iap.planRank is missing "${p.tier}"`);
            need(!/\$|€|£|\d+\s*\/\s*(mo|month|yr|year)/i.test(`${p.name} ${p.blurb}`), `iap.plans: "${p.sku}" names a price; prices come from StoreKit only`);
        }
    }
    if (input.onboarding) {
        need(input.onboarding.path?.startsWith("/"), "onboarding.path must be a path");
        need(Array.isArray(input.onboarding.destinations) && input.onboarding.destinations.length > 0, "onboarding.destinations must list at least one path");
    }
    if (problems.length)
        throw new ShellConfigError(problems);
    const apiUrl = resolveApiUrl(input.webBaseUrl, input.apiUrlOverride, opts.dev ?? isDevBundle());
    const apiHost = hostOf(apiUrl) ?? "";
    const baseHost = hostOf(input.webBaseUrl) ?? "";
    const bridge = bridgeNames(input.bridgePrefix);
    const ws = input.webSession ?? {};
    const homePath = ws.homePath ?? "/dashboard";
    const routes = { login: input.routes?.login ?? "/(auth)/login", subscribe: input.routes?.subscribe ?? "/subscribe" };
    let iap = null;
    if (iapIn) {
        const tiers = new Set(iapIn.plans.map((p) => p.tier));
        iap = {
            verifyPath: iapIn.verifyPath,
            statusPath: iapIn.statusPath ?? null,
            plans: iapIn.plans.map((p) => ({ ...p })),
            planLabels: { ...iapIn.planLabels },
            planRank: { ...iapIn.planRank },
            title: iapIn.title ?? `${input.productName} Plans`,
            subscribeHref: iapIn.subscribeHref ?? ((msg) => {
                const raw = typeof msg.tier === "string" ? msg.tier : typeof msg.plan === "string" ? msg.plan : null;
                return raw && tiers.has(raw) ? `${routes.subscribe}?tier=${encodeURIComponent(raw)}` : routes.subscribe;
            }),
        };
    }
    return Object.freeze({
        productName: input.productName.trim(),
        webBaseUrl: input.webBaseUrl.replace(/\/+$/, ""),
        apiUrl,
        apiHost,
        shellUaToken: input.shellUaToken,
        shellHeader: (input.shellHeader ?? "x-shift-shell").toLowerCase(),
        shellCookie: input.shellCookie,
        shellParam: input.shellParam ?? "shell",
        bridge,
        deepLinkScheme: input.deepLinkScheme,
        supportEmail: input.supportEmail,
        termsUrl: input.termsUrl,
        privacyUrl: input.privacyUrl,
        theme: { ...DEFAULT_THEME, ...(input.theme ?? {}) },
        phoneDuo: input.phoneDuo,
        appHosts: new Set([baseHost, apiHost, ...input.appHosts].filter(Boolean)),
        webSession: {
            mintPath: ws.mintPath ?? "/api/mobile/web-session",
            homePath,
            signedOutPaths: ws.signedOutPaths ?? [/^\/login(\/|$)/],
            mfaPaths: ws.mfaPaths ?? [/^\/auth\/mfa(\/|$)/],
            remintBudget: ws.remintBudget ?? { max: 2, windowMs: 60_000 },
        },
        externalLinks: input.externalLinks ?? "system",
        iap,
        onboarding: input.onboarding
            ? {
                path: input.onboarding.path,
                destinations: [...input.onboarding.destinations],
                message: input.onboarding.message ?? bridge.onboarded,
                doneNext: input.onboarding.doneNext ?? homePath,
            }
            : null,
        routes,
        paths: {
            telemetry: input.paths?.telemetry ?? "/api/mobile/event",
            pushToken: input.paths?.pushToken ?? "/api/mobile/push-token",
            accountDelete: input.paths?.accountDelete ?? "/api/account/delete",
            resetRedirect: input.paths?.resetRedirect ?? `${apiUrl}/auth/callback?next=${encodeURIComponent("/update-password")}`,
        },
        sendXAuthToken: input.sendXAuthToken ?? true,
        speech: { silenceGuard: input.speech?.silenceGuard ?? true },
        auth: input.auth,
    });
}
/** The WebView's applicationNameForUserAgent: "<Token>/<app version>" (RealShift canvas.tsx). */
export function shellUserAgent(shell, appVersion) {
    return `${shell.shellUaToken}/${appVersion?.trim() || "1.0"}`;
}
