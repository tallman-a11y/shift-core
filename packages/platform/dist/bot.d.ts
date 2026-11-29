/**
 * "Is anyone actually here?" — bot and noise signals for analytics, error telemetry and
 * the unprompted voice greeting.
 *
 * Sources:
 *   - isLikelyBot / isUnloading: RealShift apps/web/lib/botSignals.ts at 5a33ba9 (main
 *     83a8593) — the store shell is exempted FIRST, before any other rule. AgentShift
 *     build2/infra exempts the shell only on the zero-size-window rule; RealShift's
 *     order is the family rule (an app UA must never be judged by a crawler heuristic).
 *     RealShift lost 100% of iOS-app error reports 11/14–11/28 because WKWebView reports
 *     outerWidth/outerHeight 0.
 *   - isBotUserAgent (server side): RealShift apps/web/lib/siteVisits.ts BOT_PATTERN.
 *   - isClientHangup (server side): AgentShift build2/infra src/lib/client-hangup.ts.
 *
 * Nothing here blocks a person: a wrong "bot" guess only skips analytics, error
 * telemetry and the unprompted voice greeting.
 *
 * The client half is injected with the product's shell detector, so it never imports a
 * product file. The server half is pure and runs in any Node server.
 */
/** Client-side crawler UA test (link previews, screenshot bots, uptime checks). */
declare const UA_BOT: RegExp;
/** Server-side: crawlers, link previews, monitors, scanners — broader than UA_BOT. */
declare const SERVER_BOT_UA: RegExp;
/** Server-side: crawlers, link previews and monitors — not people. A missing UA is a bot (real browsers always send one). */
declare function isBotUserAgent(ua: string | null | undefined): boolean;
/** Server-side: the errors Node raises when the CLIENT went away — not a server fault. */
declare function isClientHangup(err: unknown): boolean;
interface BotSignals {
    /** Best-effort, cached per page load. False for every real browser and ALWAYS false in the store shell. */
    isLikelyBot(): boolean;
    /** True once the page is being left (pagehide / beforeunload); a bfcache restore clears it. */
    isUnloading(): boolean;
    /** Test hook: clear the per-page-load cache and the listeners flag. */
    reset(): void;
}
/**
 * Build the client-side signals. `isShell` is the product's shell detector
 * (createShell(config).detectShellClient) — checked FIRST.
 */
declare function createBotSignals(opts: {
    isShell: () => boolean;
}): BotSignals;

export { type BotSignals, SERVER_BOT_UA, UA_BOT, createBotSignals, isBotUserAgent, isClientHangup };
