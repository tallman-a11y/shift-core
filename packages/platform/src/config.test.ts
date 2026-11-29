import { describe, expect, it } from "vitest";
import { definePlatform, PlatformConfigError, planRank, shellNames, validatePlatformConfig, type PlatformConfigInput } from "./config";
import { AGENTSHIFT, FUNDSHIFT, REALSHIFT } from "./__fixtures__/products";

const base: PlatformConfigInput = {
  product: { name: "RealShift", slug: "realshift" },
  shell: { uaToken: "RealShiftApp", cookie: "rs_shell", bridgePrefix: "rs" },
  hosts: { canonical: "realshiftapp.com" },
  supportEmail: "support@allshiftai.com",
};

describe("definePlatform", () => {
  it("accepts all three store-shell products' real configs", () => {
    for (const c of [REALSHIFT, AGENTSHIFT, FUNDSHIFT]) expect(c.__platform).toBe(true);
  });

  it("derives the bridge names from the prefix (rs:subscribe, __RS_IAP, __rsSpeech)", () => {
    expect(REALSHIFT.shell).toMatchObject({
      header: "x-shift-shell",
      attr: "data-shell",
      iapMessage: "rs:subscribe",
      signOutMessage: "rs:signout",
      speechMessage: "rs:speech",
      iapFlag: "__RS_IAP",
      speechFlag: "__RS_SPEECH",
      speechCallback: "__rsSpeech",
    });
    expect(AGENTSHIFT.shell.iapFlag).toBe("__AS_IAP");
    expect(FUNDSHIFT.shell.attr).toBe("data-native-shell");
    expect(shellNames({ uaToken: "XApp", cookie: "x", bridgePrefix: "fs" }).speechCallback).toBe("__fsSpeech");
  });

  it("freezes the result so no module can mutate another's config", () => {
    expect(Object.isFrozen(REALSHIFT)).toBe(true);
    expect(Object.isFrozen(REALSHIFT.shell)).toBe(true);
    expect(() => {
      (REALSHIFT.shell as { uaToken: string }).uaToken = "x";
    }).toThrow();
  });

  it("applies defaults: canonical host is allowed, default rate budget, error endpoint, IAP policies", () => {
    const c = definePlatform(base);
    expect(c.hosts.allowed).toEqual(["realshiftapp.com"]);
    expect(c.rateLimit.defaultLimit).toEqual({ limit: 30, windowMs: 3_600_000 });
    expect(c.errors.endpoint).toBe("/api/observability/report");
    expect(c.apple).toBeNull();
    expect(AGENTSHIFT.apple?.onStripeBilled).toBe("refuse");
    expect(REALSHIFT.apple?.products["com.allmanshift.realshift.pro.annual"]).toEqual({ plan: "pro", interval: "year", kind: "owner" });
  });

  it("lists every problem at once, naming the field and the fix", () => {
    const bad = {
      product: { name: "", slug: "Real Shift" },
      shell: { uaToken: "RealShiftApp/1.0", cookie: "RS-Shell", bridgePrefix: "realshift", header: "X-Shift", attr: "shell" },
      hosts: { canonical: "https://realshiftapp.com", previewSuffixes: ["vercel.app"] },
      supportEmail: "nope",
      plans: { order: ["pro", "pro"], baseline: "free" },
      apple: { bundleId: "realshift", products: { "com.other.app.pro": { plan: "gold", interval: "week" } } },
      rateLimit: { limits: { shift: { limit: 0, windowMs: 1000 } } },
      errors: { endpoint: "https://x" },
    };
    const problems = validatePlatformConfig(bad);
    const text = problems.join("\n");
    for (const needle of [
      "product.name", "product.slug", "shell.uaToken", "shell.cookie", "shell.header", "shell.attr", "shell.bridgePrefix",
      "hosts:", "previewSuffixes", "supportEmail", "duplicate", "plans.baseline", "apple.bundleId", "does not start with the bundle id",
      "not in plans.order", "interval", "rateLimit.limits", "errors.endpoint",
    ]) {
      expect(text, needle).toContain(needle);
    }
    expect(() => definePlatform(bad as unknown as PlatformConfigInput)).toThrow(PlatformConfigError);
  });

  it("refuses Apple products without a plan ladder (a grant could not be ranked against Stripe)", () => {
    const problems = validatePlatformConfig({ ...base, apple: { bundleId: "com.a.b", products: { "com.a.b.pro": { plan: "pro" } } } });
    expect(problems.join()).toContain("need plans.order");
  });

  it("planRank: ladder index, -1 for unknown or no ladder", () => {
    expect(planRank(AGENTSHIFT, "trial")).toBe(0);
    expect(planRank(AGENTSHIFT, "enterprise")).toBe(5);
    expect(planRank(AGENTSHIFT, "gold")).toBe(-1);
    expect(planRank(definePlatform(base), "pro")).toBe(-1);
  });
});
