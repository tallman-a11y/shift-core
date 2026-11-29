import { describe, expect, test } from "vitest";
import {
  canvasNext, classifyNavigation, createOnboardingTracker, createRemintBudget, decideNavigation, injectedFlagsJs,
  isAppHost, isOnboardingPath, mintOutcome, parseShellMessage, shellHeaders, withShellParam,
} from "../src/index.js";
import { agentshift, fundshift, realshift } from "./products.js";

const fs = fundshift();
const rs = realshift();

describe("decideNavigation (FundShift shellRules, now family-wide)", () => {
  test("app hosts load in place, top frame or iframe", () => {
    expect(decideNavigation(fs, { url: "https://fundshiftai.com/dashboard" })).toBe("allow");
    expect(decideNavigation(fs, { url: "https://lendshiftai.com/x", isTopFrame: true })).toBe("allow");
    expect(decideNavigation(fs, { url: "https://wozbewijyvjlkixxbypm.supabase.co/storage/v1/x" })).toBe("allow");
  });
  test("off-site top frame → browser; an embedded iframe stays", () => {
    expect(decideNavigation(fs, { url: "https://checkout.stripe.com/pay" })).toBe("browser");
    expect(decideNavigation(fs, { url: "https://maps.google.com/embed", isTopFrame: false })).toBe("allow");
  });
  test("internals load in place; mailto/tel/sms go to the OS", () => {
    for (const u of ["about:blank", "data:text/html,hi", "blob:https://fundshiftai.com/1"]) expect(decideNavigation(fs, { url: u })).toBe("allow");
    for (const u of ["mailto:support@allshiftai.com", "tel:+19135550100", "sms:+19135550100"]) expect(decideNavigation(fs, { url: u })).toBe("os");
  });
  test("unparseable urls never strand the canvas", () => {
    expect(decideNavigation(fs, { url: "not a url" })).toBe("allow");
  });
});

describe("?shell=1 on our own pages in a browser sheet", () => {
  test("added on app hosts, untouched elsewhere", () => {
    expect(withShellParam(fs, "https://fundshiftai.com/terms")).toBe("https://fundshiftai.com/terms?shell=1");
    expect(withShellParam(fs, "https://example.com/a")).toBe("https://example.com/a");
    expect(isAppHost(fs, "https://www.fundshiftai.com/")).toBe(true);
    expect(isAppHost(fs, "nonsense")).toBe(false);
  });
});

describe("classifyNavigation", () => {
  test("FundShift: /login re-mints, /auth/mfa never does", () => {
    expect(classifyNavigation(fs, "https://fundshiftai.com/login")).toBe("remint");
    expect(classifyNavigation(fs, "https://fundshiftai.com/login/")).toBe("remint");
    expect(classifyNavigation(fs, "https://fundshiftai.com/auth/mfa")).toBe("mfa");
    expect(classifyNavigation(fs, "https://fundshiftai.com/dashboard")).toBe("ok");
    expect(classifyNavigation(fs, "https://example.com/login")).toBe("offsite");
  });
  test("RealShift: every role's login re-mints", () => {
    for (const p of ["/login", "/contractor/login", "/owner/login", "/tenant/login", "/investor/login"]) {
      expect(classifyNavigation(rs, `https://www.realshiftapp.com${p}`)).toBe("remint");
    }
    expect(classifyNavigation(rs, "https://www.realshiftapp.com/dashboard")).toBe("ok");
  });
});

describe("re-mint budget", () => {
  test("two a minute, then the error screen; reset on Try again", () => {
    const b = createRemintBudget(2, 60_000);
    expect(b.take(0)).toBe(true);
    expect(b.take(1000)).toBe(true);
    expect(b.take(2000)).toBe(false);
    expect(b.take(61_001)).toBe(true);
    b.reset();
    expect(b.take(61_002)).toBe(true);
  });
});

describe("parseShellMessage", () => {
  const as = agentshift();
  test("our prefix only", () => {
    expect(parseShellMessage(as, JSON.stringify({ type: "as:signout" }))).toEqual({ kind: "signout" });
    expect(parseShellMessage(as, JSON.stringify({ type: "rs:signout" }))).toBeNull();
    expect(parseShellMessage(as, "not json")).toBeNull();
    expect(parseShellMessage(as, JSON.stringify({ nope: 1 }))).toBeNull();
    expect(parseShellMessage(as, null)).toBeNull();
  });
  test("subscribe, speech, onboarded, and our other messages", () => {
    expect(parseShellMessage(as, { type: "as:subscribe", plan: "pro" })).toEqual({ kind: "subscribe", msg: { type: "as:subscribe", plan: "pro" } });
    expect(parseShellMessage(as, { type: "as:speech", action: "start", id: "1" })?.kind).toBe("speech");
    expect(parseShellMessage(rs, { type: "rs:onboarded", dest: "/discover" })).toEqual({ kind: "onboarded", dest: "/discover" });
    expect(parseShellMessage(rs, { type: "rs:onboarded" })).toEqual({ kind: "onboarded", dest: null });
    expect(parseShellMessage(as, { type: "as:haptic", style: "light" })).toEqual({ kind: "other", type: "as:haptic", msg: { type: "as:haptic", style: "light" } });
  });
});

describe("injected flags", () => {
  test("only what this binary has, always ending in true", () => {
    expect(injectedFlagsJs(rs, { iap: true, speech: true })).toBe("window.__RS_IAP = true;window.__RS_SPEECH = true; true;");
    expect(injectedFlagsJs(fs, { iap: false, speech: true })).toBe("window.__FS_SPEECH = true; true;");
    expect(injectedFlagsJs(fs, { iap: false, speech: false })).toBe(" true;");
  });
});

describe("onboarding tracker (RealShift b385a79)", () => {
  test("a destination counts only after the wizard showed", () => {
    const t = createOnboardingTracker(rs.onboarding);
    expect(t.onNavigate("/dashboard")).toBeNull(); // server hop on the way IN
    expect(t.onNavigate("/onboarding")).toBeNull();
    expect(t.onNavigate("/onboarding/step-2?x=1")).toBeNull();
    expect(t.onNavigate("/properties/new/")).toBe("/properties/new");
    expect(t.done).toBe(true);
    expect(t.onNavigate("/onboarding")).toBeNull();
    expect(t.onNavigate("/discover")).toBeNull(); // only once
  });
  test("the wizard's own message finishes it once", () => {
    const t = createOnboardingTracker(rs.onboarding);
    expect(t.onMessage()).toBe(true);
    expect(t.onMessage()).toBe(false);
  });
  test("products without onboarding never fire", () => {
    const t = createOnboardingTracker(fs.onboarding);
    expect(t.onNavigate("/onboarding")).toBeNull();
    expect(t.onMessage()).toBe(false);
    expect(isOnboardingPath(rs.onboarding, "/onboarding?step=2")).toBe(true);
    expect(isOnboardingPath(rs.onboarding, "/onboardingx")).toBe(false);
  });
});

describe("mint outcome", () => {
  test("401 = signed out; 429 and failures = error; a url = load it", () => {
    expect(mintOutcome(401, null)).toEqual({ kind: "signed-out" });
    expect(mintOutcome(429, null)).toMatchObject({ kind: "error", message: expect.stringContaining("too many") });
    expect(mintOutcome(500, null)).toEqual({ kind: "error", message: "session handoff failed (500)" });
    expect(mintOutcome(200, {})).toEqual({ kind: "error", message: "no session url" });
    expect(mintOutcome(200, { url: "https://x/auth/token?t=1" })).toEqual({ kind: "url", url: "https://x/auth/token?t=1" });
  });
  test("canvasNext keeps app paths only", () => {
    expect(canvasNext("/onboarding")).toBe("/onboarding");
    expect(canvasNext("//evil.example")).toBe("/dashboard");
    expect(canvasNext("https://evil.example")).toBe("/dashboard");
    expect(canvasNext(undefined, "/home")).toBe("/home");
  });
});

describe("shell headers", () => {
  test("shell header always; auth only with a session; x-auth-token per product", () => {
    expect(shellHeaders(rs, "ios", null)).toEqual({ "x-shift-shell": "ios" });
    expect(shellHeaders(rs, "ios", "t", true)).toEqual({ "x-shift-shell": "ios", "Content-Type": "application/json", Authorization: "Bearer t", "x-auth-token": "t" });
    expect(shellHeaders(fs, "android", "t")).toEqual({ "x-shift-shell": "android", Authorization: "Bearer t" });
  });
});
