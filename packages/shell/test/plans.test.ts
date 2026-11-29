import { describe, expect, test } from "vitest";
import { hasAnnual, planButton, sellablePlans, settleAction, visiblePlans, type CurrentPlan } from "../src/index.js";
import { agentshift, fundshift, realshift } from "./products.js";

const fsc = fundshift().iap!;
const asc = agentshift().iap!;
const rsc = realshift().iap!;
const fsPlan = (tier: string) => fsc.plans.find((p) => p.tier === tier)!;

describe("settleAction (finish only after the server applied it)", () => {
  test("2xx finishes", () => {
    for (const s of [200, 201, 204]) expect(settleAction(s)).toBe("finish");
  });
  test("401 and transient failures keep the transaction for StoreKit to replay", () => {
    for (const s of [401, 403, 429, 500, 502, 503]) expect(settleAction(s)).toBe("keep");
  });
  test("permanent refusals finish so it stops replaying", () => {
    for (const s of [400, 404, 409]) expect(settleAction(s)).toBe("finish-refused");
  });
});

describe("planButton", () => {
  const trial: CurrentPlan = { plan: "trial", apple: false, external: false };
  test("no product → Unavailable", () => {
    expect(planButton(trial, fsPlan("pro"), false, fsc.planRank)).toEqual({ enabled: false, label: "Unavailable" });
  });
  test("a trial can buy anything", () => {
    for (const t of ["starter", "pro", "elite"]) expect(planButton(trial, fsPlan(t), true, fsc.planRank).enabled).toBe(true);
  });
  test("billed elsewhere is never sold again", () => {
    const stripe: CurrentPlan = { plan: "starter", apple: false, external: true };
    expect(planButton(stripe, fsPlan("elite"), true, fsc.planRank)).toEqual({ enabled: false, label: "Unavailable" });
    expect(planButton({ ...trial, blocked: "Your plan is billed outside the app." }, fsPlan("pro"), true, fsc.planRank).enabled).toBe(false);
  });
  test("a non-Apple plan only buys above itself", () => {
    const granted: CurrentPlan = { plan: "pro", apple: false, external: false };
    expect(planButton(granted, fsPlan("starter"), true, fsc.planRank)).toEqual({ enabled: false, label: "Included in your plan" });
    expect(planButton(granted, fsPlan("pro"), true, fsc.planRank)).toEqual({ enabled: false, label: "Included in your plan" });
    expect(planButton(granted, fsPlan("elite"), true, fsc.planRank)).toEqual({ enabled: true, label: "Subscribe" });
  });
  test("Apple-billed moves up or down; current matches the product when known", () => {
    const apple: CurrentPlan = { plan: "solo", apple: true, external: false, appleProductId: "com.allmanshift.agentshift.solo.annual" };
    const [soloM, soloY, proM] = asc.plans;
    expect(planButton(apple, soloY, true, asc.planRank)).toEqual({ enabled: false, label: "Current plan" });
    expect(planButton(apple, soloM, true, asc.planRank)).toEqual({ enabled: true, label: "Subscribe" });
    expect(planButton(apple, proM, true, asc.planRank).enabled).toBe(true);
    const noId: CurrentPlan = { plan: "solo", apple: true, external: false };
    expect(planButton(noId, soloM, true, asc.planRank).label).toBe("Current plan");
  });
});

describe("sellable / visible plans", () => {
  const products = Object.fromEntries(rsc.plans.map((p) => [p.sku, {}]));
  test("groups filter, order kept, a plan the store didn't return is hidden", () => {
    expect(sellablePlans(rsc.plans, products, "contractor").map((p) => p.name)).toEqual(["Contractor Pro"]);
    expect(sellablePlans(rsc.plans, products, "owner")).toHaveLength(5);
    const partial = { [rsc.plans[0].sku]: {} };
    expect(sellablePlans(rsc.plans, partial, "owner").map((p) => p.sku)).toEqual([rsc.plans[0].sku]);
  });
  test("the toggle keeps a tier that has only one interval (AgentShift Pro, RealShift Scale)", () => {
    const owner = sellablePlans(rsc.plans, products, "owner");
    expect(hasAnnual(owner)).toBe(true);
    expect(visiblePlans(owner, "year").map((p) => `${p.tier}/${p.interval}`)).toEqual(["pro/year", "team/year", "scale/month"]);
    expect(visiblePlans(owner, "month").map((p) => `${p.tier}/${p.interval}`)).toEqual(["pro/month", "team/month", "scale/month"]);
    const asAll = sellablePlans(asc.plans, Object.fromEntries(asc.plans.map((p) => [p.sku, {}])));
    expect(visiblePlans(asAll, "year").map((p) => `${p.tier}/${p.interval}`)).toEqual(["solo/year", "pro/month"]);
  });
  test("monthly-only products: no toggle, everything listed", () => {
    const fsAll = sellablePlans(fsc.plans, Object.fromEntries(fsc.plans.map((p) => [p.sku, {}])));
    expect(hasAnnual(fsAll)).toBe(false);
    expect(visiblePlans(fsAll, "year")).toHaveLength(3);
  });
});
