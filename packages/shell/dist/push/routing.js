/**
 * Pure push routing + notification date normalisation. No React Native imports.
 *
 * Source: AgentShift build2/mobile lib/pushRouting.ts (the most complete: tab ownership
 * of web routes, canvas devices, the iOS-seconds / Android-milliseconds date fix, the
 * fail-open freshness window), generalised so each product passes its own tab table.
 */
/** A safe in-app path: leading slash, never protocol-relative. */
export function safePath(p) {
    return typeof p === "string" && p.startsWith("/") && !p.startsWith("//") ? p : null;
}
export function createPushRouter(cfg) {
    const home = cfg.tabs.find((t) => t.screen === cfg.homeScreen) ?? cfg.tabs[0];
    if (!home)
        throw new Error("createPushRouter: at least one tab is required");
    const canvasScreen = cfg.canvasScreen ?? "canvas";
    /** The native tab that shows this web route's head view, or null when only the canvas has it. */
    function tabForWebPath(path) {
        for (const t of cfg.tabs)
            for (const re of t.webPaths ?? [])
                if (re.test(path))
                    return t.href;
        return null;
    }
    /**
     * A push payload { screen, id?, path? | url? } → an in-app route. `canvasDevice` =
     * tablets (and phones while PHONE_DUO is on), where everything is a web route.
     */
    function routeForPush(data, canvasDevice) {
        const screen = typeof data?.screen === "string" ? data.screen : "";
        const path = safePath(data?.path) ?? safePath(data?.url);
        const tab = cfg.tabs.find((t) => t.screen === screen);
        if (canvasDevice)
            return { kind: "canvas", next: path ?? tab?.canvasPath ?? home.canvasPath };
        if (tab)
            return { kind: "tab", href: tab.href };
        if (screen === canvasScreen && path)
            return { kind: "canvas", next: path };
        if (path) {
            const owner = tabForWebPath(path);
            // A deep web route the phone has no native screen for opens in the shell.
            return owner ? { kind: "tab", href: owner } : { kind: "canvas", next: path };
        }
        return { kind: "tab", href: home.href };
    }
    return { tabForWebPath, routeForPush };
}
/**
 * A notification's tap time in milliseconds. `date` units differ by platform (verified in
 * expo-notifications 0.32.17): iOS serialises timeIntervalSince1970 — SECONDS; Android
 * getOriginDate().getTime() — MILLISECONDS. Normalise by magnitude (seconds ~1e9, ms ~1e12).
 * NaN when there is no usable date (Android can hand back a half-empty object, expo#34523).
 */
export function tappedAtMs(raw) {
    return typeof raw === "number" && Number.isFinite(raw) ? (raw < 1e11 ? raw * 1000 : raw) : Number.NaN;
}
/**
 * Whether a cold-start "last notification response" is fresh enough to route. Fails OPEN:
 * an unreadable timestamp must not silently drop every tap-to-launch deep link (clearing
 * the last response is what ends the replay loop; this is a second layer only).
 */
export function isFreshTap(raw, now, windowMs = 5 * 60 * 1000) {
    const ms = tappedAtMs(raw);
    return !Number.isFinite(ms) || now - ms < windowMs;
}
