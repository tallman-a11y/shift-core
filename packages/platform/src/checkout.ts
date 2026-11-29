/**
 * Stripe checkout guards for the store shell and Apple-billed accounts.
 *
 * Source: FundShift fix/iap lib/checkoutGuard.ts (c5f4cc94); RealShift's checkout 403 in
 * the shell (763de5c) is the same rule inline.
 *   - In the store shell, a purchase happens through Apple In-App Purchase, never a web
 *     checkout (App Review 3.1.1) → 403.
 *   - An App Store-billed account can't also start a Stripe checkout (double billing) → 409.
 *
 * Framework-free: standard Responses.
 */
import type { Shell } from "./shell";

export const SHELL_CHECKOUT_MESSAGE = "Subscriptions in the app are made through the App Store.";
export const APPLE_BILLED_MESSAGE = "This plan is billed through the App Store. Manage it in your Apple ID settings.";

/** 403 when the request comes from the store shell, else null. */
export function shellCheckoutRefusal(shell: Pick<Shell, "isShellRequest">, req: { headers: { get(name: string): string | null } }): Response | null {
  if (!shell.isShellRequest(req.headers)) return null;
  return Response.json({ error: SHELL_CHECKOUT_MESSAGE }, { status: 403 });
}

/** 409 when the account's plan is billed by Apple, else null. Pass the account's billing_source. */
export function appleBilledRefusal(billingSource: string | null | undefined): Response | null {
  if (billingSource !== "apple") return null;
  return Response.json({ error: APPLE_BILLED_MESSAGE }, { status: 409 });
}
