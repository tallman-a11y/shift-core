/**
 * Cron authorisation + failure surfacing for scheduled routes.
 *
 * Sources:
 *   - isAuthorizedCron / requireCron: AgentShift origin/main src/lib/cron-auth.ts (97fca41),
 *     identical in spirit to FundShift origin/master lib/cron-auth.ts. Both fail CLOSED and
 *     compare in constant time. RealShift's apps/web/lib/cron-auth.ts (83a8593) is behind:
 *     it compares with `!==` (timing leak) and lets every request through outside
 *     production when CRON_SECRET is unset. The family rule is the AgentShift one.
 *   - CronFailures / cronQueryFailed / runCron: RealShift apps/web/lib/cron-guard.ts
 *     (83a8593), with the alert sink injected instead of importing errorAlert.
 *
 * Framework-free: requireCron returns a standard `Response` (works as a Next route
 * handler return value); a plain Node server (GroundShift backend) calls
 * isAuthorizedCron(req.headers.authorization, secret) directly. The compare uses no
 * node:crypto, so it also runs on the edge.
 */

const enc = new TextEncoder();

/** Constant-time string compare (length leaks; the header format already gives it away). */
export function timingSafeEqualString(a: string, b: string): boolean {
  const x = enc.encode(a);
  const y = enc.encode(b);
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

/** Pure check: does this Authorization header carry `Bearer <secret>`? Fails closed on an empty secret. */
export function isAuthorizedCron(authorization: string | null | undefined, secret: string | null | undefined): boolean {
  if (!secret) return false;
  return timingSafeEqualString(authorization ?? "", `Bearer ${secret}`);
}

function envSecret(): string | undefined {
  const p = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  return p?.env?.CRON_SECRET;
}

/**
 * Returns a 401 Response to short-circuit with, or `null` when the caller is authorised.
 *
 *   const denied = requireCron(req); if (denied) return denied
 *
 * `secret` defaults to process.env.CRON_SECRET. Unset or empty → every request is refused:
 * a missing env var can never turn a cron endpoint into a public trigger.
 */
export function requireCron(req: { headers: { get(name: string): string | null } }, opts: { secret?: string | null; log?: (msg: string) => void } = {}): Response | null {
  const secret = opts.secret === undefined ? envSecret() : opts.secret;
  if (!secret) {
    (opts.log ?? console.error)("[cron-auth] CRON_SECRET is not set — rejecting cron request");
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isAuthorizedCron(req.headers.get("authorization"), secret)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  return null;
}

export interface CronAlert {
  level: "warning" | "error";
  source: "cron";
  route: string;
  message: string;
  stack?: string | null;
}

export type CronAlertSink = (alert: CronAlert) => Promise<void> | void;

/**
 * The three cron failure shapes, uniform (RealShift: two dead columns went unnoticed
 * for weeks because every cron destructured `{ data }` and dropped `error`):
 *   • primary query failed  → cronQueryFailed()   (alert + 500 so the scheduler marks it failed)
 *   • per-row query failed  → new CronFailures().add() then flush() (count, alert ONCE)
 *   • unexpected throw      → runCron()           (alert + 500, never swallowed)
 */
export function createCronGuard(opts: { alert: CronAlertSink; routePrefix?: string }) {
  const routeFor = (name: string) => `${opts.routePrefix ?? "/api/cron"}/${name}`;
  const send = async (a: CronAlert) => {
    try {
      await opts.alert(a);
    } catch {
      /* alerting must never throw */
    }
  };

  class CronFailures {
    count = 0;
    first: string | null = null;
    readonly name: string;
    constructor(name: string) {
      this.name = name;
    }

    /** Record a per-item failure. Accepts a PostgrestError-like or any thrown value. */
    add(err: { message?: string } | string | null | undefined, context?: string): void {
      this.count++;
      if (this.first === null) {
        const msg = typeof err === "string" ? err : err?.message ?? String(err);
        this.first = context ? `${context}: ${msg}` : msg;
      }
    }

    /** Alert once (count + first message) if anything failed. */
    async flush(): Promise<void> {
      if (this.count === 0) return;
      await send({
        level: "error",
        source: "cron",
        route: routeFor(this.name),
        message: `[cron/${this.name}] ${this.count} per-item quer${this.count === 1 ? "y" : "ies"} failed — first: ${this.first}`,
      });
    }
  }

  async function cronQueryFailed(name: string, message: string, stack?: string | null): Promise<Response> {
    await send({ level: "error", source: "cron", route: routeFor(name), message: `[cron/${name}] query failed: ${message}`, stack: stack ?? null });
    return Response.json({ error: message }, { status: 500 });
  }

  async function runCron(name: string, body: () => Promise<Response>): Promise<Response> {
    try {
      return await body();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await send({
        level: "error",
        source: "cron",
        route: routeFor(name),
        message: `[cron/${name}] unhandled error: ${message}`,
        stack: err instanceof Error ? err.stack ?? null : null,
      });
      return Response.json({ error: message }, { status: 500 });
    }
  }

  return { CronFailures, cronQueryFailed, runCron };
}
