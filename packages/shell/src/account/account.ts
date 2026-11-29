/**
 * Account helpers every store app needs.
 *
 * deleteAccount: real, immediate in-app deletion (App Store 5.1.1(v) / Play policy).
 * POST paths.accountDelete with the Bearer token and { confirm: "DELETE" }: the server
 * cancels any Stripe subscription, purges storage + owned rows and deletes the auth user
 * (founders / demo get a 403 with their own message). On success THIS device signs out;
 * the auth gate returns to login.
 *
 * Source: AgentShift build2/mobile lib/account.ts (scope-local sign-out, signed-out guard,
 * support email in the failure copy) — RealShift's sends no body and signs out globally,
 * FundShift's is the same as AgentShift's with a global sign-out. Body and headers are a
 * superset all three web routes accept (RealShift reads x-auth-token, which is sent).
 *
 * Pure of React Native: the platform for the shell header is passed in (default "ios").
 */
import type { ShellConfig } from "../config.js";
import { shellHeaders } from "../http.js";

export type AccountShell = Pick<ShellConfig, "apiUrl" | "auth" | "supportEmail" | "shellHeader" | "sendXAuthToken" | "paths">;

export type DeleteResult = { ok: true } | { ok: false; error: string; status?: number };

export async function deleteAccount(shell: AccountShell, opts: { platform?: string } = {}): Promise<DeleteResult> {
  try {
    const token = await shell.auth.getAccessToken().catch(() => null);
    if (!token) return { ok: false, error: "You're signed out — sign in and try again." };
    const res = await fetch(`${shell.apiUrl}${shell.paths.accountDelete}`, {
      method: "POST",
      headers: shellHeaders(shell, opts.platform ?? "ios", token, true),
      body: JSON.stringify({ confirm: "DELETE" }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      return {
        ok: false,
        status: res.status,
        error: data.error ?? `Deletion failed — email ${shell.supportEmail} and we'll finish it by hand.`,
      };
    }
    // The login no longer exists server-side; clear this device only.
    await shell.auth.signOutLocal().catch(() => undefined);
    return { ok: true };
  } catch {
    return { ok: false, error: "Network error — please try again." };
  }
}

/** Sign out on this device only (the canvas handshake, a 401, the account screen). */
export async function signOut(shell: Pick<ShellConfig, "auth">): Promise<void> {
  await shell.auth.signOutLocal().catch(() => undefined);
}

/** `mailto:` for the support address, with an optional subject. */
export function supportMailto(shell: Pick<ShellConfig, "supportEmail" | "productName">, subject?: string): string {
  const s = subject ?? `${shell.productName} support`;
  return `mailto:${shell.supportEmail}?subject=${encodeURIComponent(s)}`;
}

/** The reset-password email request (forgot-password screen). Normalises the address and the rate-limit message. */
export async function requestPasswordReset(shell: Pick<ShellConfig, "auth" | "paths">, email: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const e = email.trim().toLowerCase();
  if (!e) return { ok: false, error: "Enter your email." };
  if (!shell.auth.resetPassword) return { ok: false, error: "Password reset isn't available in this app." };
  const { error } = await shell.auth.resetPassword(e, shell.paths.resetRedirect);
  if (error) return { ok: false, error: /rate limit/i.test(error) ? "Too many reset emails. Give it a few minutes and try again." : error };
  return { ok: true };
}
