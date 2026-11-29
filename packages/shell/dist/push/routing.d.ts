/**
 * Pure push routing + notification date normalisation. No React Native imports.
 *
 * Source: AgentShift build2/mobile lib/pushRouting.ts (the most complete: tab ownership
 * of web routes, canvas devices, the iOS-seconds / Android-milliseconds date fix, the
 * fail-open freshness window), generalised so each product passes its own tab table.
 */
export type PushTarget<Href extends string = string> = {
    kind: "tab";
    href: Href;
} | {
    kind: "canvas";
    next: string;
};
export type PushTab<Href extends string = string> = {
    /** The payload's `screen` value ("deals"). */
    screen: string;
    /** The native route ("/(tabs)/deals"). */
    href: Href;
    /** Web routes whose head view this tab shows (the web MobileTabBar groups). */
    webPaths?: RegExp[];
    /** The web route a canvas device opens for this screen ("/pipeline"). */
    canvasPath: string;
};
export type PushRouterConfig<Href extends string = string> = {
    tabs: PushTab<Href>[];
    /** The tab unknown payloads land on (its `screen`). Default: the first tab. */
    homeScreen?: string;
    /** The `screen` value that means "open this path in the canvas". Default "canvas". */
    canvasScreen?: string;
};
/** A safe in-app path: leading slash, never protocol-relative. */
export declare function safePath(p: unknown): string | null;
export declare function createPushRouter<Href extends string>(cfg: PushRouterConfig<Href>): {
    tabForWebPath: (path: string) => Href | null;
    routeForPush: (data: Record<string, unknown> | undefined, canvasDevice: boolean) => PushTarget<Href>;
};
/**
 * A notification's tap time in milliseconds. `date` units differ by platform (verified in
 * expo-notifications 0.32.17): iOS serialises timeIntervalSince1970 — SECONDS; Android
 * getOriginDate().getTime() — MILLISECONDS. Normalise by magnitude (seconds ~1e9, ms ~1e12).
 * NaN when there is no usable date (Android can hand back a half-empty object, expo#34523).
 */
export declare function tappedAtMs(raw: unknown): number;
/**
 * Whether a cold-start "last notification response" is fresh enough to route. Fails OPEN:
 * an unreadable timestamp must not silently drop every tap-to-launch deep link (clearing
 * the last response is what ends the replay loop; this is a second layer only).
 */
export declare function isFreshTap(raw: unknown, now: number, windowMs?: number): boolean;
