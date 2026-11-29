export const NO_PLAN = { plan: "trial", apple: false, external: false };
export function planButton(current, plan, hasProduct, rank) {
    if (!hasProduct)
        return { enabled: false, label: "Unavailable" };
    if (current.external || current.blocked)
        return { enabled: false, label: "Unavailable" };
    if (current.apple) {
        // Apple-billed: move up or down inside the subscription group (StoreKit prorates).
        const isCurrent = current.appleProductId ? current.appleProductId === plan.sku : current.plan === plan.tier;
        return isCurrent ? { enabled: false, label: "Current plan" } : { enabled: true, label: "Subscribe" };
    }
    if ((rank[current.plan] ?? 0) >= (rank[plan.tier] ?? 0))
        return { enabled: false, label: "Included in your plan" };
    return { enabled: true, label: "Subscribe" };
}
/** The plans the App Store returned, in the configured order, filtered to one group. */
export function sellablePlans(plans, products, group) {
    return plans.filter((p) => !!products[p.sku] && (!group || (p.group ?? null) === group));
}
/** Both intervals are on sale, so the Monthly / Annual toggle shows. */
export function hasAnnual(plans) {
    return plans.some((p) => p.interval === "year") && plans.some((p) => p.interval === "month");
}
/** Plans for the Monthly / Annual toggle: a tier with no product on that interval stays listed. */
export function visiblePlans(sellable, billing) {
    if (!hasAnnual(sellable))
        return [...sellable];
    return sellable.filter((p) => p.interval === billing || !sellable.some((q) => q.tier === p.tier && q.interval === billing));
}
export function settleAction(status) {
    if (status >= 200 && status < 300)
        return "finish";
    if (status === 400 || status === 404 || status === 409)
        return "finish-refused";
    return "keep"; // 401 (signed out), 5xx, 429, anything unexpected: StoreKit replays it
}
/** The App Review 3.1.2 auto-renewal disclosure (RealShift subscribe.tsx, approved 11/24). */
export const RENEWAL_TERMS = "Payment is charged to your Apple ID account when you confirm the purchase. Subscriptions renew automatically " +
    "unless canceled at least 24 hours before the end of the current period, and your account is charged for " +
    "renewal within 24 hours before the period ends. Manage or cancel any time in your App Store account settings.";
