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
/** Constant-time string compare (length leaks; the header format already gives it away). */
declare function timingSafeEqualString(a: string, b: string): boolean;
/** Pure check: does this Authorization header carry `Bearer <secret>`? Fails closed on an empty secret. */
declare function isAuthorizedCron(authorization: string | null | undefined, secret: string | null | undefined): boolean;
/**
 * Returns a 401 Response to short-circuit with, or `null` when the caller is authorised.
 *
 *   const denied = requireCron(req); if (denied) return denied
 *
 * `secret` defaults to process.env.CRON_SECRET. Unset or empty → every request is refused:
 * a missing env var can never turn a cron endpoint into a public trigger.
 */
declare function requireCron(req: {
    headers: {
        get(name: string): string | null;
    };
}, opts?: {
    secret?: string | null;
    log?: (msg: string) => void;
}): Response | null;
interface CronAlert {
    level: "warning" | "error";
    source: "cron";
    route: string;
    message: string;
    stack?: string | null;
}
type CronAlertSink = (alert: CronAlert) => Promise<void> | void;
/**
 * The three cron failure shapes, uniform (RealShift: two dead columns went unnoticed
 * for weeks because every cron destructured `{ data }` and dropped `error`):
 *   • primary query failed  → cronQueryFailed()   (alert + 500 so the scheduler marks it failed)
 *   • per-row query failed  → new CronFailures().add() then flush() (count, alert ONCE)
 *   • unexpected throw      → runCron()           (alert + 500, never swallowed)
 */
declare function createCronGuard(opts: {
    alert: CronAlertSink;
    routePrefix?: string;
}): {
    CronFailures: {
        new (name: string): {
            count: number;
            first: string | null;
            readonly name: string;
            /** Record a per-item failure. Accepts a PostgrestError-like or any thrown value. */
            add(err: {
                message?: string;
            } | string | null | undefined, context?: string): void;
            /** Alert once (count + first message) if anything failed. */
            flush(): Promise<void>;
        };
    };
    cronQueryFailed: (name: string, message: string, stack?: string | null) => Promise<Response>;
    runCron: (name: string, body: () => Promise<Response>) => Promise<Response>;
};

export { type CronAlert, type CronAlertSink, createCronGuard, isAuthorizedCron, requireCron, timingSafeEqualString };
