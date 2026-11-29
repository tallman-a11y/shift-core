/**
 * Who is calling, and what may that session do — framework-free, DB injected.
 *
 * Sources:
 *   - resolveAuthedUser: RealShift apps/web/lib/supabase/auth.ts at a29c225 (main
 *     83a8593). Cookie session (web) or `Authorization: Bearer <access_token>` (mobile);
 *     BOTH paths return a client that RESPECTS RLS as the caller. The Bearer path used to
 *     hand back the service-role client (RLS off), so tenant isolation on the whole
 *     mobile surface rested on every handler remembering its own `.eq("user_id", …)` —
 *     one slip was an IDOR with any valid token (security audit 2026-11-26). The service
 *     role may VERIFY the token; it is never the client handed to the route. Conformance
 *     rule auth/no-bearer-service-role enforces this in every product.
 *   - seatActivation / sessionProvesEmail / authMethodsOf: RealShift
 *     lib/portals/activation.ts (67a83a1) — possession of the invite token is the only
 *     seat activation path; an e-mail match only ROUTES; tenant/contractor links are
 *     written only from a session whose JWT `amr` proves the e-mail.
 */

/** Minimal user shape (a Supabase `User` fits). */
export interface AuthUser {
  id: string;
  email?: string | null;
}

/** `Bearer <token>` from an Authorization header, or null. */
export function bearerToken(headers: { get(name: string): string | null }): string | null {
  const h = headers.get("authorization") ?? headers.get("Authorization") ?? "";
  if (!/^Bearer\s+/i.test(h)) return null;
  const t = h.replace(/^Bearer\s+/i, "").trim();
  return t || null;
}

export interface AuthDeps<U extends AuthUser, DB> {
  /** The SSR cookie session: its client and user (null user when signed out). */
  cookieSession(): Promise<{ user: U | null; db: DB }>;
  /** Verify an access token (e.g. serviceClient.auth.getUser(token)). Returns the user or null. */
  verifyAccessToken(token: string): Promise<U | null>;
  /**
   * An RLS-scoped client carrying the caller's JWT (anon key + Authorization header).
   * ⛔ Never a service-role client.
   */
  userClientForToken(token: string): DB;
}

export type AuthResult<U, DB> = { user: U; db: DB; via: "cookie" | "bearer" } | { user: null; db: DB; via: null };

/**
 * Resolve the caller from the cookie session first, then a Bearer token. Both paths
 * return an RLS-scoped client. Destructure as `{ user, db: supabase }` to drop into
 * existing handlers.
 */
export async function resolveAuthedUser<U extends AuthUser, DB>(request: { headers: { get(name: string): string | null } }, deps: AuthDeps<U, DB>): Promise<AuthResult<U, DB>> {
  const cookie = await deps.cookieSession();
  if (cookie.user) return { user: cookie.user, db: cookie.db, via: "cookie" };
  const token = bearerToken(request.headers);
  if (token) {
    let user: U | null = null;
    try {
      user = await deps.verifyAccessToken(token);
    } catch {
      user = null;
    }
    if (user) return { user, db: deps.userClientForToken(token), via: "bearer" };
  }
  return { user: null, db: cookie.db, via: null };
}

// ─── Seat activation (pure) ─────────────────────────────────────────────────

export type SeatForActivation = { email: string; auth_user_id: string | null; status: string };
export type ActivationDecision = { ok: true; email_matches: boolean; rebind: boolean } | { ok: false; reason: "revoked" | "other_account" };

const norm = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();

/**
 * May this signed-in user activate the seat the invite TOKEN resolved to?
 *   - bound to this same user → ok, `rebind` (idempotent re-accept);
 *   - bound to someone else   → other_account (never re-bound);
 *   - unbound                 → ok (the token only ever reached the invited inbox).
 * `email_matches` is reported so the audit trail can show an accept from another address.
 */
export function seatActivation(seat: SeatForActivation, user: { id: string; email?: string | null }): ActivationDecision {
  if (seat.status === "revoked") return { ok: false, reason: "revoked" };
  const email_matches = norm(seat.email) !== "" && norm(seat.email) === norm(user.email);
  if (seat.auth_user_id === user.id) return { ok: true, email_matches, rebind: true };
  if (seat.auth_user_id) return { ok: false, reason: "other_account" };
  return { ok: true, email_matches, rebind: false };
}

/**
 * GoTrue `amr` methods that prove the user controls the account's e-mail address: they
 * clicked something sent to it (magic link / OTP / recovery / invite) or an identity
 * provider vouched for it. `password` and `email/signup` do not — signup may be
 * auto-confirmed, so a password account can carry anyone's address.
 */
export const EMAIL_PROVING_METHODS: ReadonlySet<string> = new Set(["magiclink", "otp", "recovery", "invite", "oauth", "sso/saml"]);

function b64urlToString(s: string): string {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=");
  if (typeof atob === "function") {
    const bin = atob(b64);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  }
  return Buffer.from(b64, "base64").toString("utf8");
}

/** The `amr` methods on a Supabase access token (unverified decode — only call on a token the server already accepted). */
export function authMethodsOf(accessToken: string | null | undefined): string[] {
  if (!accessToken) return [];
  const parts = accessToken.split(".");
  if (parts.length < 2) return [];
  try {
    const payload = JSON.parse(b64urlToString(parts[1])) as { amr?: unknown };
    if (!Array.isArray(payload.amr)) return [];
    return payload.amr.map((a) => (a && typeof a === "object" ? String((a as { method?: unknown }).method ?? "") : "")).filter(Boolean);
  } catch {
    return [];
  }
}

/** True when the session was established through an e-mail-proving method. */
export function sessionProvesEmail(accessToken: string | null | undefined): boolean {
  return authMethodsOf(accessToken).some((m) => EMAIL_PROVING_METHODS.has(m));
}

/** Escape a value for a PostgREST `ilike` pattern (`%`, `_` and `*` are wildcards). RealShift lib/portals/visibility.ts. */
export function escapeLikePattern(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/[%_]/g, (m) => `\\${m}`).replace(/\*/g, "\\*");
}
