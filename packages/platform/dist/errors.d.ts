/**
 * Client-safe error reporter + the server half of the ingest route.
 *
 * Source: AgentShift build2/infra src/lib/reportClientError.ts (the most advanced copy:
 * per-tab rate limit + 5 s duplicate drop, text/plain bodies, bot + unload filter) plus
 * RealShift apps/web/lib/reportClientError.ts's production-only gate (a local `next dev`
 * shares the production Supabase, 2026-10-28). FundShift origin/master has neither the
 * bot filter nor the rate limit.
 *
 * fetch(keepalive) FIRST: WKWebView (every Shift app's canvas shell) accepts sendBeacon
 * calls but silently never delivers them — zero iPad reports ever landed in RealShift
 * while the same page's normal fetches all worked (2026-08-26, Apple WebView law #3).
 * sendBeacon stays only as the fallback when fetch throws or rejects. Both send
 * text/plain: application/json makes sendBeacon a CORS-preflighted request it cannot
 * complete. The ingest route must parse the body as JSON whatever its content type
 * (readClientErrorBody).
 *
 * Fully swallowed — reporting must never throw.
 */
interface ClientErrorPayload {
    message: string;
    stack?: string | null;
    /** Page path; defaults to window.location.pathname. */
    url?: string | null;
    /** RealShift's name for `url`; both are sent. */
    route?: string | null;
    digest?: string | null;
    level?: "warning" | "error" | "fatal";
    context?: Record<string, unknown> | null;
}
interface ClientErrorReporterOptions {
    /** Ingest route. Use config.errors.endpoint. */
    endpoint: string;
    /** Bot / unload filter (createBotSignals). A crawler's render is not a user's error. */
    signals?: {
        isLikelyBot(): boolean;
        isUnloading(): boolean;
    };
    /** Send at all? Default: only when NODE_ENV === "production". */
    enabled?: () => boolean;
    /** Per-tab cap. Default 10 per minute. */
    maxPerMinute?: number;
}
declare function createClientErrorReporter(opts: ClientErrorReporterOptions): (payload: ClientErrorPayload) => void;
/** Ingest route: parse the body as JSON whatever its content type. Null when unreadable or not an object. */
declare function readClientErrorBody(req: {
    text(): Promise<string>;
}): Promise<Record<string, unknown> | null>;
/**
 * A client report is recorded, never escalated (AgentShift build2/infra): anonymous
 * callers used to choose their own level, including "fatal", which emails the admins.
 */
declare function clientReportLevel(): "warning";
/** Clip a string so a runaway message/stack can't bloat a row (RealShift reportError). */
declare function clip(s: string | null | undefined, max: number): string | null;

export { type ClientErrorPayload, type ClientErrorReporterOptions, clientReportLevel, clip, createClientErrorReporter, readClientErrorBody };
