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
export declare const NO_PLAN: CurrentPlan;
export type PlanButton = {
    enabled: boolean;
    label: string;
};
export declare function planButton(current: CurrentPlan, plan: ShellPlan, hasProduct: boolean, rank: Record<string, number>): PlanButton;
/** The plans the App Store returned, in the configured order, filtered to one group. */
export declare function sellablePlans(plans: readonly ShellPlan[], products: Record<string, unknown>, group?: string | null): ShellPlan[];
/** Both intervals are on sale, so the Monthly / Annual toggle shows. */
export declare function hasAnnual(plans: readonly ShellPlan[]): boolean;
/** Plans for the Monthly / Annual toggle: a tier with no product on that interval stays listed. */
export declare function visiblePlans(sellable: readonly ShellPlan[], billing: "month" | "year"): ShellPlan[];
export type SettleAction = "finish" | "keep" | "finish-refused";
export declare function settleAction(status: number): SettleAction;
/** The App Review 3.1.2 auto-renewal disclosure (RealShift subscribe.tsx, approved 11/24). */
export declare const RENEWAL_TERMS: string;
