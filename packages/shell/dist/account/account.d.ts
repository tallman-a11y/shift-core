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
export type AccountShell = Pick<ShellConfig, "apiUrl" | "auth" | "supportEmail" | "shellHeader" | "sendXAuthToken" | "paths">;
export type DeleteResult = {
    ok: true;
} | {
    ok: false;
    error: string;
    status?: number;
};
export declare function deleteAccount(shell: AccountShell, opts?: {
    platform?: string;
}): Promise<DeleteResult>;
/** Sign out on this device only (the canvas handshake, a 401, the account screen). */
export declare function signOut(shell: Pick<ShellConfig, "auth">): Promise<void>;
/** `mailto:` for the support address, with an optional subject. */
export declare function supportMailto(shell: Pick<ShellConfig, "supportEmail" | "productName">, subject?: string): string;
/** The reset-password email request (forgot-password screen). Normalises the address and the rate-limit message. */
export declare function requestPasswordReset(shell: Pick<ShellConfig, "auth" | "paths">, email: string): Promise<{
    ok: true;
} | {
    ok: false;
    error: string;
}>;
