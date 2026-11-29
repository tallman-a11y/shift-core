// Ported from AgentShift build2/mobile lib/reviewConfig.test.ts and generalised: the same
// checks now run over each product's (trimmed) app.json / eas.json / package.json.
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { review } from "../src/index.js";
import { agentshift, fundshift, realshift } from "./products.js";

const fixture = (p: string) => JSON.parse(readFileSync(new URL(`./fixtures/${p}.json`, import.meta.url), "utf8"));

describe("AgentShift build2/mobile (the port target)", () => {
  const f = fixture("as");
  const skus = agentshift().iap!.plans.map((p) => p.sku);

  test("IAP product ids are exactly the three the web verifies, prefixed by the bundle id", () => {
    expect(skus).toEqual([
      "com.allmanshift.agentshift.solo.monthly",
      "com.allmanshift.agentshift.solo.annual",
      "com.allmanshift.agentshift.pro.monthly",
    ]);
    expect(review.checkAppConfig(f, { productName: "AgentShift", features: ["iap"], skus, bundlePrefixedSkus: true, capabilities: [] })).toEqual([]);
  });

  test("passes the whole checklist", () => {
    const problems = review.checkAppConfig(f, {
      productName: "AgentShift",
      features: ["canvas", "iap", "speech", "push", "updates", "router"],
      capabilities: ["microphone", "speech", "camera", "photos", "photosAdd"],
      skus,
      bundlePrefixedSkus: true,
    });
    expect(problems).toEqual([]);
  });
});

describe("RealShift main (approved 1.1.0, now 1.1.1)", () => {
  test("passes, with camera/photos coming from the expo-image-picker plugin and the Android submit profile present", () => {
    const problems = review.checkAppConfig(fixture("rs"), {
      productName: "RealShift",
      features: ["canvas", "iap", "speech", "push", "updates", "router"],
      skus: realshift().iap!.plans.map((p) => p.sku),
      bundlePrefixedSkus: true,
      androidSubmit: true,
    });
    expect(problems).toEqual([]);
  });
});

describe("FundShift fix/review (what the checker catches)", () => {
  const problems = review.checkAppConfig(fixture("fs"), {
    productName: "FundShift",
    features: ["canvas", "iap", "speech", "push", "updates", "router"],
    skus: fundshift().iap!.plans.map((p) => p.sku),
    bundlePrefixedSkus: true,
  });
  test("flags the hand-set build number and the purpose strings that don't name the product", () => {
    expect(problems.some((p) => p.includes("ios.buildNumber is hand-set"))).toBe(true);
    expect(problems.some((p) => p.includes("NSCameraUsageDescription should name FundShift"))).toBe(true);
  });
  test("mic + speech strings come from the expo-speech-recognition plugin and pass", () => {
    expect(problems.some((p) => p.includes("NSMicrophoneUsageDescription"))).toBe(false);
    expect(problems.some((p) => p.includes("NSSpeechRecognitionUsageDescription"))).toBe(false);
  });
});

describe("checker basics", () => {
  test("an empty app fails loudly", () => {
    const problems = review.checkAppConfig({ expo: {} }, { productName: "X", features: ["canvas", "iap", "updates"] });
    const all = problems.join("\n");
    for (const frag of ["NSMicrophoneUsageDescription", "ITSAppUsesNonExemptEncryption", "expo-iap", "runtimeVersion", "updates.url", "supportsTablet"]) expect(all).toContain(frag);
  });
  test("a GroundShift-style native app checks only what it uses", () => {
    const expo = {
      runtimeVersion: { policy: "appVersion" },
      updates: { url: "https://u.expo.dev/x" },
      ios: { supportsTablet: true, infoPlist: { ITSAppUsesNonExemptEncryption: false, NSLocationWhenInUseUsageDescription: "GroundShift uses your location for the route." } },
      plugins: ["expo-notifications", "expo-router"],
    };
    expect(review.checkAppConfig({ expo }, { productName: "GroundShift", features: ["push", "updates", "router"], capabilities: ["location"] })).toEqual([]);
  });
});
