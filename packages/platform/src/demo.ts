/**
 * Demo accounts: the throwaway canvas rule and the payments guard.
 *
 * Sources:
 *   - isThrowawayDemo / canvasPersistence: RealShift apps/web/app/dashboard/page.tsx
 *     (83a8593) — `throwaway = demo === "showcase" || (is_demo && demo_persona)`, then
 *     `persist={!throwaway}` and no saved session. AgentShift build2/ui
 *     src/lib/canvas-session.ts made it a pure function after the iPad blank-space bug
 *     (one shared demo account restored a desktop visitor's 750px window on an iPad,
 *     play-through 2026-11-26 M6). Here both shapes are one rule: a SHARED demo
 *     (is_demo with a persona, or a product whose demo is one shared account) or a
 *     showcase/intro launch is throwaway; a dedicated App Review login (is_demo false, or
 *     RealShift's persona-less review account) persists like any account.
 *   - demoPaymentsBlocked: RealShift apps/web/lib/demoGuard.ts (67a83a1) — demo sessions
 *     never reach Stripe (a persona playthrough opened a LIVE Checkout from a throwaway
 *     demo user and created a real Stripe customer). DB injected; a standard Response.
 */

/**
 * Is this canvas session throwaway (never persist, never restore)?
 *  - `showcase`: the ?demo=showcase / ?demo=intro launch param was present.
 *  - `sharedDemo`: true when the product's demo is ONE account every visitor signs into
 *    (AgentShift); then is_demo alone is throwaway. RealShift's per-visitor demo needs a persona.
 */
export function isThrowawayDemo(input: { isDemo: boolean | null | undefined; demoPersona?: string | null; showcase?: boolean; sharedDemo?: boolean }): boolean {
  if (input.showcase) return true;
  if (!input.isDemo) return false;
  if (input.sharedDemo) return true;
  return !!input.demoPersona;
}

/** The two canvas props the throwaway rule sets: pass both straight to CanvasProvider / CanvasHost. */
export function canvasPersistence<S>(throwaway: boolean, saved: S): { persist: boolean; savedSession: S | undefined } {
  return { persist: !throwaway, savedSession: throwaway ? undefined : saved };
}

export const DEMO_PAYMENTS_MESSAGE = "Payments are disabled in the demo.";

/** A minimal Supabase-like reader: from(table).select(cols).eq(col, v).maybeSingle(). */
export interface RowReader {
  from(table: string): {
    select(columns: string): {
      eq(column: string, value: unknown): { maybeSingle(): PromiseLike<{ data: unknown; error?: unknown }> };
    };
  };
}

/**
 * Call before any Stripe API call in a billing / payout route:
 *
 *   const blocked = await demoPaymentsBlocked(adminClient, user.id); if (blocked) return blocked;
 *
 * Reads `<table>.<column>` (default profiles.is_demo) by `<idColumn>` (default id). A
 * failed read does not block (the route's own auth still applies).
 */
export async function demoPaymentsBlocked(db: RowReader, userId: string, opts: { table?: string; idColumn?: string; column?: string } = {}): Promise<Response | null> {
  const column = opts.column ?? "is_demo";
  try {
    const { data } = await db.from(opts.table ?? "profiles").select(column).eq(opts.idColumn ?? "id", userId).maybeSingle();
    if (!(data as Record<string, unknown> | null)?.[column]) return null;
  } catch {
    return null;
  }
  return Response.json({ error: DEMO_PAYMENTS_MESSAGE, demo: true }, { status: 403 });
}
