// The three store-shell products' platform configs, as their current code states them
// (RealShift main 83a8593, AgentShift main 97fca41 / build2, FundShift fix/iap c5f4cc94).
// Used by the tests so every module is exercised with each product's real names, and
// copied into docs/PLATFORM.md as each product's lib/platform.ts starting point.
import { definePlatform } from "../config";

export const REALSHIFT = definePlatform({
  product: { name: "RealShift", slug: "realshift" },
  shell: { uaToken: "RealShiftApp", cookie: "rs_shell", bridgePrefix: "rs" },
  hosts: { canonical: "realshiftapp.com", allowed: ["www.realshiftapp.com"] },
  supportEmail: "support@allshiftai.com",
  plans: { order: ["starter", "pro", "team", "scale"], baseline: "starter" },
  apple: {
    bundleId: "com.allmanshift.realshift",
    products: {
      "com.allmanshift.realshift.pro.monthly": { plan: "pro", interval: "month", kind: "owner" },
      "com.allmanshift.realshift.pro.annual": { plan: "pro", interval: "year", kind: "owner" },
      "com.allmanshift.realshift.team.monthly": { plan: "team", interval: "month", kind: "owner" },
      "com.allmanshift.realshift.team.annual": { plan: "team", interval: "year", kind: "owner" },
      "com.allmanshift.realshift.scale.monthly": { plan: "scale", interval: "month", kind: "owner" },
      "com.allmanshift.realshift.contractor.pro.monthly": { plan: "pro", interval: "month", kind: "contractor" },
    },
  },
});

export const AGENTSHIFT = definePlatform({
  product: { name: "AgentShift", slug: "agentshift" },
  shell: { uaToken: "AgentShiftApp", cookie: "as_shell", bridgePrefix: "as" },
  hosts: { canonical: "agentshiftapp.com", allowed: ["www.agentshiftapp.com"] },
  supportEmail: "support@allshiftai.com",
  plans: { order: ["trial", "solo", "pro", "team", "brokerage", "enterprise"], baseline: "trial" },
  apple: {
    bundleId: "com.allmanshift.agentshift",
    products: {
      "com.allmanshift.agentshift.solo.monthly": { plan: "solo", interval: "month" },
      "com.allmanshift.agentshift.solo.annual": { plan: "solo", interval: "year" },
      "com.allmanshift.agentshift.pro.monthly": { plan: "pro", interval: "month" },
    },
    onStripeBilled: "refuse",
  },
});

export const FUNDSHIFT = definePlatform({
  product: { name: "FundShift", slug: "fundshift" },
  shell: { uaToken: "FundShiftApp", cookie: "ls_shell", bridgePrefix: "fs", attr: "data-native-shell" },
  hosts: { canonical: "fundshiftai.com", allowed: ["www.fundshiftai.com"] },
  supportEmail: "support@allshiftai.com",
  plans: { order: ["trial", "starter", "pro", "elite", "branch", "enterprise"], baseline: "trial" },
  apple: {
    bundleId: "com.allshiftai.lendshift",
    products: {
      "com.allshiftai.lendshift.starter.monthly": { plan: "starter" },
      "com.allshiftai.lendshift.pro.monthly": { plan: "pro" },
      "com.allshiftai.lendshift.elite.monthly": { plan: "elite" },
    },
    onStripeBilled: "raise-only",
  },
});
