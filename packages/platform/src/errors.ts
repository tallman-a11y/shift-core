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

export interface ClientErrorPayload {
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

export interface ClientErrorReporterOptions {
  /** Ingest route. Use config.errors.endpoint. */
  endpoint: string;
  /** Bot / unload filter (createBotSignals). A crawler's render is not a user's error. */
  signals?: { isLikelyBot(): boolean; isUnloading(): boolean };
  /** Send at all? Default: only when NODE_ENV === "production". */
  enabled?: () => boolean;
  /** Per-tab cap. Default 10 per minute. */
  maxPerMinute?: number;
}

function isProduction(): boolean {
  const p = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  return p?.env?.NODE_ENV === "production";
}

export function createClientErrorReporter(opts: ClientErrorReporterOptions): (payload: ClientErrorPayload) => void {
  const max = opts.maxPerMinute ?? 10;
  const sent: number[] = [];
  const recent = new Map<string, number>();
  const enabled = opts.enabled ?? isProduction;

  function allowed(message: string, now: number): boolean {
    // Same message within 5 s → drop (React strict mode, retry loops).
    const last = recent.get(message);
    if (last != null && now - last < 5_000) return false;
    recent.set(message, now);
    if (recent.size > 200) recent.delete(recent.keys().next().value as string);
    while (sent.length > 0 && now - sent[0] > 60_000) sent.shift();
    if (sent.length >= max) return false;
    sent.push(now);
    return true;
  }

  return function reportClientError(payload: ClientErrorPayload): void {
    if (typeof window === "undefined") return;
    try {
      if (opts.signals && (opts.signals.isLikelyBot() || opts.signals.isUnloading())) return;
    } catch {
      /* report anyway */
    }
    try {
      if (!enabled()) return;
    } catch {
      return;
    }
    try {
      const message = (payload.message || "Client error").slice(0, 2000);
      if (!allowed(message, Date.now())) return;
      const path = payload.url ?? payload.route ?? window.location?.pathname ?? null;
      const body = JSON.stringify({
        ...payload,
        message,
        url: path,
        route: payload.route ?? path,
        context: { ...(payload.context ?? {}), userAgent: (navigator.userAgent || "").slice(0, 300) },
      });
      const endpoint = opts.endpoint;
      const beacon = () => {
        try {
          navigator.sendBeacon?.(endpoint, new Blob([body], { type: "text/plain;charset=UTF-8" }));
        } catch {
          /* nothing left to try */
        }
      };
      try {
        void fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=UTF-8" },
          body,
          keepalive: true,
        }).catch(beacon);
      } catch {
        beacon();
      }
    } catch {
      // never throw from the reporter
    }
  };
}

/** Ingest route: parse the body as JSON whatever its content type. Null when unreadable or not an object. */
export async function readClientErrorBody(req: { text(): Promise<string> }): Promise<Record<string, unknown> | null> {
  try {
    const parsed = JSON.parse(await req.text()) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * A client report is recorded, never escalated (AgentShift build2/infra): anonymous
 * callers used to choose their own level, including "fatal", which emails the admins.
 */
export function clientReportLevel(): "warning" {
  return "warning";
}

/** Clip a string so a runaway message/stack can't bloat a row (RealShift reportError). */
export function clip(s: string | null | undefined, max: number): string | null {
  if (!s) return null;
  return s.length > max ? s.slice(0, max) : s;
}
