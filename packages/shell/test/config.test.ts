import { describe, expect, test } from "vitest";
import { ShellConfigError, bridgeNames, defineShell, resolveApiUrl, shellUserAgent } from "../src/index.js";
import { agentshift, fakeAuth, fundshift, realshift } from "./products.js";

describe("resolveApiUrl (the localhost OTA guard)", () => {
  test("a release bundle never trusts a localhost override", () => {
    expect(resolveApiUrl("https://www.realshiftapp.com", "http://localhost:3000", false)).toBe("https://www.realshiftapp.com");
    expect(resolveApiUrl("https://x.com", "http://10.0.2.2:3000", false)).toBe("https://x.com");
    expect(resolveApiUrl("https://x.com", "http://127.0.0.1:3000", false)).toBe("https://x.com");
  });
  test("a release bundle takes a real override; a dev bundle takes anything", () => {
    expect(resolveApiUrl("https://x.com", "https://staging.x.com/", false)).toBe("https://staging.x.com");
    expect(resolveApiUrl("https://x.com", "http://localhost:3000", true)).toBe("http://localhost:3000");
    expect(resolveApiUrl("https://x.com/", null, false)).toBe("https://x.com");
    expect(resolveApiUrl("https://x.com", "  ", false)).toBe("https://x.com");
  });
});

describe("bridge names", () => {
  test("derive the exact names each product's web half already uses", () => {
    expect(bridgeNames("rs")).toEqual({
      prefix: "rs", signout: "rs:signout", subscribe: "rs:subscribe", speech: "rs:speech", onboarded: "rs:onboarded",
      iapEvent: "rs:iap", iapFlag: "__RS_IAP", speechFlag: "__RS_SPEECH", speechCallback: "__rsSpeech",
    });
    expect(bridgeNames("as").iapFlag).toBe("__AS_IAP");
    expect(bridgeNames("fs").speechCallback).toBe("__fsSpeech");
  });
});

describe("defineShell", () => {
  test("the three product configs resolve", () => {
    const rs = realshift();
    expect(rs.apiUrl).toBe("https://www.realshiftapp.com");
    expect([...rs.appHosts].sort()).toEqual(["fugjrfpsnfviqocmthcl.supabase.co", "realshiftapp.com", "www.realshiftapp.com"]);
    expect(rs.routes.login).toBe("/(auth)/login");
    expect(rs.onboarding?.message).toBe("rs:onboarded");
    expect(rs.onboarding?.doneNext).toBe("/dashboard");
    expect(rs.paths.resetRedirect).toBe("https://realshiftapp.com/update-password");
    expect(agentshift().paths.resetRedirect).toBe("https://agentshiftapp.com/auth/callback?next=%2Fupdate-password");
    const as = agentshift();
    expect(as.iap?.title).toBe("AgentShift Plans");
    expect(as.iap?.statusPath).toBe("/api/iap/status");
    expect(as.phoneDuo).toBe(false);
    const fs = fundshift();
    expect(fs.appHosts.has("lendshiftai.com")).toBe(true);
    expect(fs.webSession.remintBudget).toEqual({ max: 2, windowMs: 60_000 });
    expect(fs.webSession.mfaPaths.some((m) => typeof m !== "string" && m.test("/auth/mfa"))).toBe(true);
  });

  test("the default subscribe href takes tier or plan, only when it is a real tier", () => {
    const as = agentshift();
    expect(as.iap!.subscribeHref({ type: "as:subscribe", plan: "pro" })).toBe("/subscribe?tier=pro");
    expect(as.iap!.subscribeHref({ type: "as:subscribe", tier: "solo" })).toBe("/subscribe?tier=solo");
    expect(as.iap!.subscribeHref({ type: "as:subscribe", plan: "brokerage" })).toBe("/subscribe");
    expect(as.iap!.subscribeHref({ type: "as:subscribe" })).toBe("/subscribe");
  });

  test("RealShift's custom href keeps its owner / contractor groups", () => {
    const rs = realshift();
    expect(rs.iap!.subscribeHref({ tier: "contractor" })).toBe("/subscribe?group=contractor");
    expect(rs.iap!.subscribeHref({ tier: "team" })).toBe("/subscribe?group=owner&tier=team");
  });

  test("every problem is reported at once", () => {
    let err: ShellConfigError | null = null;
    try {
      defineShell({
        productName: "",
        webBaseUrl: "http://insecure.example",
        shellUaToken: "Bad Token",
        shellCookie: "",
        bridgePrefix: "RS",
        deepLinkScheme: "Real Shift",
        supportEmail: "nope",
        termsUrl: "/terms",
        privacyUrl: "",
        phoneDuo: true,
        appHosts: ["https://www.x.com/"],
        auth: {} as never,
        iap: {
          verifyPath: "api/verify",
          plans: [
            { sku: "com.x.pro.monthly", tier: "pro", interval: "month", name: "Pro", blurb: "Only $9.99 / month" },
            { sku: "com.x.pro.monthly", tier: "max", interval: "month", name: "Max", blurb: "More" },
          ],
          planLabels: { pro: "Pro" },
          planRank: { pro: 1 },
        },
      });
    } catch (e) {
      err = e as ShellConfigError;
    }
    expect(err).toBeInstanceOf(ShellConfigError);
    const all = err!.problems.join("\n");
    for (const frag of ["productName", "webBaseUrl", "shellUaToken", "bridgePrefix", "deepLinkScheme", "supportEmail", "termsUrl", "privacyUrl", "shellCookie", "bare host", "auth must", "verifyPath", "duplicate product id", "planLabels is missing \"max\"", "planRank is missing \"max\"", "names a price"]) {
      expect(all).toContain(frag);
    }
  });

  test("the resolved config is frozen", () => {
    const rs = realshift();
    expect(Object.isFrozen(rs)).toBe(true);
  });

  test("shell UA = <Token>/<version>", () => {
    expect(shellUserAgent(realshift(fakeAuth()), "1.1.1")).toBe("RealShiftApp/1.1.1");
    expect(shellUserAgent(fundshift(), null)).toBe("FundShiftApp/1.0");
  });
});
