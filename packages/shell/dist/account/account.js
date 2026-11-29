import { shellHeaders } from "../http.js";
export async function deleteAccount(shell, opts = {}) {
    try {
        const token = await shell.auth.getAccessToken().catch(() => null);
        if (!token)
            return { ok: false, error: "You're signed out — sign in and try again." };
        const res = await fetch(`${shell.apiUrl}${shell.paths.accountDelete}`, {
            method: "POST",
            headers: shellHeaders(shell, opts.platform ?? "ios", token, true),
            body: JSON.stringify({ confirm: "DELETE" }),
        });
        if (!res.ok) {
            const data = (await res.json().catch(() => ({})));
            return {
                ok: false,
                status: res.status,
                error: data.error ?? `Deletion failed — email ${shell.supportEmail} and we'll finish it by hand.`,
            };
        }
        // The login no longer exists server-side; clear this device only.
        await shell.auth.signOutLocal().catch(() => undefined);
        return { ok: true };
    }
    catch {
        return { ok: false, error: "Network error — please try again." };
    }
}
/** Sign out on this device only (the canvas handshake, a 401, the account screen). */
export async function signOut(shell) {
    await shell.auth.signOutLocal().catch(() => undefined);
}
/** `mailto:` for the support address, with an optional subject. */
export function supportMailto(shell, subject) {
    const s = subject ?? `${shell.productName} support`;
    return `mailto:${shell.supportEmail}?subject=${encodeURIComponent(s)}`;
}
/** The reset-password email request (forgot-password screen). Normalises the address and the rate-limit message. */
export async function requestPasswordReset(shell, email) {
    const e = email.trim().toLowerCase();
    if (!e)
        return { ok: false, error: "Enter your email." };
    if (!shell.auth.resetPassword)
        return { ok: false, error: "Password reset isn't available in this app." };
    const { error } = await shell.auth.resetPassword(e, shell.paths.resetRedirect);
    if (error)
        return { ok: false, error: /rate limit/i.test(error) ? "Too many reset emails. Give it a few minutes and try again." : error };
    return { ok: true };
}
