/**
 * The three products' shell configs, as they would be written in each app's
 * lib/shell.ts. Values read from the source apps (2026-11-28):
 *   RealShift  rs-ref origin/main 83a8593 apps/mobile
 *   AgentShift agentshift-mobile origin/build2/mobile
 *   FundShift  lendshift-mobile fix/review c5548fa8
 * Tests pin the shared modules against these so a migration is behaviour-identical.
 */
import { defineShell, type ShellAuth, type ShellConfig } from "../src/index.js";

export const fakeAuth = (token: string | null = "tok", userId: string | null = "u1"): ShellAuth & { signedOut: number } => {
  const a = {
    signedOut: 0,
    async getAccessToken() { return token; },
    async getUserId() { return userId; },
    async signOutLocal() { a.signedOut++; },
    async resetPassword(_email: string, _redirect: string) { return { error: null }; },
  };
  return a;
};

const RS_BLURB_PRO = "Up to 20 properties, ShiftLens, analytics and the full AI toolkit.";

export function realshift(auth: ShellAuth = fakeAuth()): ShellConfig {
  return defineShell({
    productName: "RealShift",
    webBaseUrl: "https://www.realshiftapp.com",
    shellUaToken: "RealShiftApp",
    shellCookie: "rs_shell",
    bridgePrefix: "rs",
    deepLinkScheme: "realshift",
    supportEmail: "support@allshiftai.com",
    termsUrl: "https://www.realshiftapp.com/terms",
    privacyUrl: "https://www.realshiftapp.com/privacy",
    phoneDuo: true,
    appHosts: ["realshiftapp.com", "fugjrfpsnfviqocmthcl.supabase.co"],
    webSession: { signedOutPaths: [/^(\/(contractor|owner|tenant|investor))?\/login/] },
    theme: { bg: "#050b14", surface: "#0f1623", accent: "#14b8a6", onAccent: "#04211d" },
    iap: {
      verifyPath: "/api/billing/apple/verify",
      plans: [
        { sku: "com.allmanshift.realshift.pro.monthly", tier: "pro", interval: "month", name: "Pro", blurb: RS_BLURB_PRO, group: "owner" },
        { sku: "com.allmanshift.realshift.pro.annual", tier: "pro", interval: "year", name: "Pro", blurb: RS_BLURB_PRO, group: "owner" },
        { sku: "com.allmanshift.realshift.team.monthly", tier: "team", interval: "month", name: "Team", blurb: "Up to 60 properties, team seats and portfolio reporting.", group: "owner" },
        { sku: "com.allmanshift.realshift.team.annual", tier: "team", interval: "year", name: "Team", blurb: "Up to 60 properties, team seats and portfolio reporting.", group: "owner" },
        { sku: "com.allmanshift.realshift.scale.monthly", tier: "scale", interval: "month", name: "Scale", blurb: "Up to 150 properties for growing operations.", group: "owner" },
        { sku: "com.allmanshift.realshift.contractor.pro.monthly", tier: "pro", interval: "month", name: "Contractor Pro", blurb: "Standalone estimates with AI pricing, scope builder and quote templates.", group: "contractor" },
      ],
      planLabels: { free: "Free", starter: "Free", trial: "Trial", pro: "Pro", team: "Team", scale: "Scale", enterprise: "Enterprise", invited: "Free" },
      planRank: { free: 0, starter: 0, invited: 0, trial: 0, pro: 1, team: 2, scale: 3, enterprise: 4 },
      // RealShift's canvas posts { type: "rs:subscribe", tier } where tier "contractor" = the contractor group.
      subscribeHref: (msg) => {
        const tier = typeof msg.tier === "string" ? msg.tier : null;
        if (tier === "contractor") return "/subscribe?group=contractor";
        return tier ? `/subscribe?group=owner&tier=${encodeURIComponent(tier)}` : "/subscribe?group=owner";
      },
    },
    onboarding: { path: "/onboarding", destinations: ["/dashboard", "/properties/new", "/discover"] },
    paths: { resetRedirect: "https://realshiftapp.com/update-password" }, // RealShift forgot-password.tsx REDIRECT_URL
    speech: { silenceGuard: false }, // RealShift's approved bridge has no guard: keep the refactor behaviour-identical
    auth,
  });
}

const AS_BUNDLE = "com.allmanshift.agentshift";

export function agentshift(auth: ShellAuth = fakeAuth()): ShellConfig {
  return defineShell({
    productName: "AgentShift",
    webBaseUrl: "https://agentshiftapp.com",
    shellUaToken: "AgentShiftApp",
    shellCookie: "as_shell",
    bridgePrefix: "as",
    deepLinkScheme: "agentshift",
    supportEmail: "support@allshiftai.com",
    termsUrl: "https://agentshiftapp.com/terms",
    privacyUrl: "https://agentshiftapp.com/privacy",
    phoneDuo: false, // first App Review: exactly RealShift's approved build 23
    appHosts: ["www.agentshiftapp.com", "zryulalemnmasyubxzcm.supabase.co"],
    webSession: { signedOutPaths: ["/", "", /^\/login(\/|$)/, /^\/portal\/login(\/|$)/] },
    theme: { bg: "#0b0910", accent: "#d4a843", onAccent: "#1a1206" },
    iap: {
      verifyPath: "/api/iap/verify",
      statusPath: "/api/iap/status",
      plans: [
        { sku: `${AS_BUNDLE}.solo.monthly`, tier: "solo", interval: "month", name: "Solo", blurb: "The whole canvas for one agent: contacts, deals, deadlines, CMAs and Shift." },
        { sku: `${AS_BUNDLE}.solo.annual`, tier: "solo", interval: "year", name: "Solo", blurb: "The whole canvas for one agent: contacts, deals, deadlines, CMAs and Shift." },
        { sku: `${AS_BUNDLE}.pro.monthly`, tier: "pro", interval: "month", name: "Pro", blurb: "Everything in Solo, unlimited contacts and CMAs, Hey Shift by voice and family referrals." },
      ],
      planLabels: { trial: "Trial", solo: "Solo", pro: "Pro", team: "Team", brokerage: "Brokerage", enterprise: "Enterprise" },
      planRank: { trial: 0, solo: 1, pro: 2, team: 3, brokerage: 4, enterprise: 5 },
    },
    onboarding: { path: "/onboarding", destinations: ["/dashboard"] },
    auth,
  });
}

export function fundshift(auth: ShellAuth = fakeAuth()): ShellConfig {
  return defineShell({
    productName: "FundShift",
    webBaseUrl: "https://fundshiftai.com",
    shellUaToken: "FundShiftApp",
    shellCookie: "ls_shell",
    bridgePrefix: "fs",
    deepLinkScheme: "lendshift",
    supportEmail: "support@allshiftai.com",
    termsUrl: "https://fundshiftai.com/terms",
    privacyUrl: "https://fundshiftai.com/privacy",
    phoneDuo: true,
    appHosts: ["www.fundshiftai.com", "lendshiftai.com", "www.lendshiftai.com", "wozbewijyvjlkixxbypm.supabase.co"],
    externalLinks: "sheet",
    routes: { login: "/login" },
    paths: { pushToken: "/api/push/register-expo" },
    sendXAuthToken: false,
    iap: {
      verifyPath: "/api/billing/apple/verify",
      plans: [
        { sku: "com.allshiftai.lendshift.starter.monthly", tier: "starter", interval: "month", name: "Starter", blurb: "Your own apply page, unlimited self-sourced leads, AI speed-to-lead replies." },
        { sku: "com.allshiftai.lendshift.pro.monthly", tier: "pro", interval: "month", name: "Pro", blurb: "Everything in Starter, plus pre-approval letters and the full deal room." },
        { sku: "com.allshiftai.lendshift.elite.monthly", tier: "elite", interval: "month", name: "Elite", blurb: "Everything in Pro, plus the AI video bio studio and priority support." },
      ],
      planLabels: { trial: "Trial", starter: "Starter", pro: "Pro", elite: "Elite", branch: "Branch", enterprise: "Enterprise" },
      planRank: { trial: 0, starter: 1, pro: 2, elite: 3, branch: 4, enterprise: 5 },
    },
    auth,
  });
}
