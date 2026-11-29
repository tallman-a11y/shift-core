/**
 * Pure subscribe-screen and transaction rules. No React Native imports.
 *
 * Sources:
 *  - planButton: FundShift fix/review shellRules.planButton (a plan billed elsewhere is
 *    never sold again; org plans) with AgentShift build2/mobile's appleProductId match for
 *    "Current plan" (an Apple account on Solo annual is not "current" on Solo monthly).
 *  - visiblePlans: AgentShift subscribe.tsx (a tier with no annual product stays listed
 *    under "Annual"), which generalises RealShift's owner-only toggle.
 *  - settleAction: FundShift / RealShift iap.ts settle(): finish ONLY after the server
 *    answered 2xx; 401 keeps the transaction for the next session; 400/404/409 are
 *    permanent refusals and finish so StoreKit stops replaying; anything else keeps it.
 */
import type { ShellPlan } from "../config.js";

export type CurrentPlan = {
  /** The account's plan id ("trial", "pro", ...). */
  plan: string;
  /** Display label; defaults to planLabels[plan]. */
  label?: string | null;
  /** Billed by Apple (billing_source = 'apple'). */
  apple: boolean;
  /** Billed or granted outside the App Store (Stripe, an organization, a founder grant): never sold again here. */
  external: boolean;
  /** Managed by an organization. */
  org?: boolean;
  /** The App Store product the Apple subscription is on, when known. */
  appleProductId?: string | null;
  /** The server's one sentence for an account that must not buy here (AgentShift /api/iap/status `message`). */
  blocked?: string | null;
};

export const NO_PLAN: CurrentPlan = { plan: "trial", apple: false, external: false };

export type PlanButton = { enabled: boolean; label: string };

export function planButton(current: CurrentPlan, plan: ShellPlan, hasProduct: boolean, rank: Record<string, number>): PlanButton {
  if (!hasProduct) return { enabled: false, label: "Unavailable" };
  if (current.external || current.blocked) return { enabled: false, label: "Unavailable" };
  if (current.apple) {
    // Apple-billed: move up or down inside the subscription group (StoreKit prorates).
    const isCurrent = current.appleProductId ? current.appleProductId === plan.sku : current.plan === plan.tier;
    return isCurrent ? { enabled: false, label: "Current plan" } : { enabled: true, label: "Subscribe" };
  }
  if ((rank[current.plan] ?? 0) >= (rank[plan.tier] ?? 0)) return { enabled: false, label: "Included in your plan" };
  return { enabled: true, label: "Subscribe" };
}

/** The plans the App Store returned, in the configured order, filtered to one group. */
export function sellablePlans(plans: readonly ShellPlan[], products: Record<string, unknown>, group?: string | null): ShellPlan[] {
  return plans.filter((p) => !!products[p.sku] && (!group || (p.group ?? null) === group));
}

/** Both intervals are on sale, so the Monthly / Annual toggle shows. */
export function hasAnnual(plans: readonly ShellPlan[]): boolean {
  return plans.some((p) => p.interval === "year") && plans.some((p) => p.interval === "month");
}

/** Plans for the Monthly / Annual toggle: a tier with no product on that interval stays listed. */
export function visiblePlans(sellable: readonly ShellPlan[], billing: "month" | "year"): ShellPlan[] {
  if (!hasAnnual(sellable)) return [...sellable];
  return sellable.filter((p) => p.interval === billing || !sellable.some((q) => q.tier === p.tier && q.interval === billing));
}

export type SettleAction = "finish" | "keep" | "finish-refused";

export function settleAction(status: number): SettleAction {
  if (status >= 200 && status < 300) return "finish";
  if (status === 400 || status === 404 || status === 409) return "finish-refused";
  return "keep"; // 401 (signed out), 5xx, 429, anything unexpected: StoreKit replays it
}

/** The App Review 3.1.2 auto-renewal disclosure (RealShift subscribe.tsx, approved 11/24). */
export const RENEWAL_TERMS =
  "Payment is charged to your Apple ID account when you confirm the purchase. Subscriptions renew automatically " +
  "unless canceled at least 24 hours before the end of the current period, and your account is charged for " +
  "renewal within 24 hours before the period ends. Manage or cancel any time in your App Store account settings.";
