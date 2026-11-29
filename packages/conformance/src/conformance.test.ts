// Self-test: the kit against two fixture mini-repos — one that keeps every family rule,
// one that breaks every rule — plus the allowlist mechanics and the rule heuristics.
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { checkConformance, formatReport, ruleApplies } from "./check";
import { RULES } from "./rules";
import { willNameIn } from "./rules/brand";
import { commerceHits } from "./rules/shell";
import { replayMigrations } from "./rules/db";
import { Ctx } from "./ctx";
import { definePlatform } from "@allshift/platform/config";
import type { ConformanceOptions, Profile } from "./types";

const FIX = join(fileURLToPath(new URL(".", import.meta.url)), "..", "fixtures");

const passConfig = definePlatform({
  product: { name: "TestShift", slug: "testshift" },
  shell: { uaToken: "TestShiftApp", cookie: "ts_shell", bridgePrefix: "ts" },
  hosts: { canonical: "testshift.com" },
  supportEmail: "support@allshiftai.com",
  plans: { order: ["trial", "pro"], baseline: "trial" },
  apple: { bundleId: "com.allshiftai.testshift", products: { "com.allshiftai.testshift.pro.monthly": { plan: "pro" } } },
});

const failConfig = {
  product: { name: "FailShift", slug: "failshift" },
  shell: { uaToken: "FailShiftApp", cookie: "fs_shell", bridgePrefix: "fx" },
  hosts: { canonical: "failshift.com" },
  supportEmail: "help@failshift.com",
  plans: { order: ["trial", "pro"], baseline: "trial" },
  apple: { bundleId: "com.allshiftai.failshift", products: { "com.allshiftai.failshift.pro.monthly": { plan: "pro" } } },
};

const pass: ConformanceOptions = {
  root: join(FIX, "pass"),
  mobileRoot: join(FIX, "pass", "mobile"),
  platformConfig: passConfig,
  messaging: true,
  privacy: { exportTables: { notes: "user_id" }, excluded: {} },
};
const fail: ConformanceOptions = {
  root: join(FIX, "fail"),
  mobileRoot: join(FIX, "fail", "mobile"),
  platformConfig: failConfig,
  messaging: true,
  privacy: { exportTables: {}, excluded: {} },
};

describe("the pass fixture keeps every family rule", () => {
  const report = checkConformance(pass);
  it("fails nothing and warns about nothing", () => {
    const bad = report.results.filter((r) => r.status === "fail" || r.status === "warn");
    expect(bad.map((r) => r.rule), formatReport(report)).toEqual([]);
  });
  it("runs every rule (none skipped) with all five profiles active", () => {
    expect(report.profiles.sort()).toEqual(["ai-routes", "brand", "native-app", "store-shell", "web"]);
    expect(report.results.filter((r) => r.status === "skip").map((r) => `${r.rule}: ${r.skipped}`)).toEqual([]);
    expect(report.results).toHaveLength(RULES.length);
  });
  it("rules that look for LOCAL copies pass because the platform is wired instead", () => {
    for (const id of ["bot/shell-exempt-first", "errors/bot-filtered", "cron/fail-closed"]) {
      expect(report.results.find((r) => r.rule === id)!.info?.join(), id).toMatch(/@allshift\/platform/);
    }
  });
});

describe("the fail fixture breaks every family rule", () => {
  const report = checkConformance(fail);
  const status = Object.fromEntries(report.results.map((r) => [r.rule, r.status]));
  for (const rule of RULES) {
    it(`${rule.id} reports it (${rule.severity})`, () => {
      expect(status[rule.id], formatReport(report)).toBe(rule.severity === "error" ? "fail" : "warn");
    });
  }
  it("every finding names a file and a fix", () => {
    for (const r of report.results) for (const f of r.findings) {
      expect(f.file, `${r.rule}`).toBeTruthy();
      expect(f.fix.length, `${r.rule} fix`).toBeGreaterThan(10);
    }
  });
  it("names the specific offenders", () => {
    const find = (rule: string) => report.results.find((r) => r.rule === rule)!.findings;
    expect(find("shell/no-ipad-ua")[0]).toMatchObject({ file: "lib/shell.ts", message: expect.stringContaining("isNativeShell") });
    expect(find("auth/no-bearer-service-role")[0].file).toBe("lib/supabase/auth.ts");
    expect(find("cron/fail-closed").map((f) => f.message).join()).toMatch(/timing leak.*unset|unset.*timing leak/);
    expect(find("brand/no-will").map((f) => f.file).sort()).toEqual(["app/api/chat/route.ts", "components/Concierge.tsx", "components/Concierge.tsx"]);
    expect(find("iap/products-match").map((f) => f.message).join("\n")).toMatch(/gold\.monthly.*server does not know[\s\S]*pro\.monthly is configured but the app never offers it/);
    expect(find("native/plist-purpose-strings").map((f) => f.message.split(" needs ")[1]).sort()).toEqual(["NSCameraUsageDescription", "NSMicrophoneUsageDescription", "NSPhotoLibraryUsageDescription", "NSSpeechRecognitionUsageDescription"]);
    expect(find("db/rls-enabled")[0].message).toBe("public.secrets never enables row level security");
    expect(find("shell/commerce-free")[0]).toMatchObject({ file: "components/Pricing.tsx", hits: { upgrade: 1, "/pricing": 1, "$29/mo": 1, "free trial": 1 } });
  });
  it("lists the failing rules", () => {
    expect(report.failing.length).toBe(RULES.filter((r) => r.severity === "error").length);
  });
});

describe("profiles", () => {
  it("GroundShift-style web + ai-routes runs no store-shell or native rule", () => {
    const report = checkConformance({ ...fail, profiles: ["web", "ai-routes"], mobileRoot: undefined });
    const ran = new Set(report.results.map((r) => r.rule));
    expect(ran.has("shell/commerce-free")).toBe(false);
    expect(ran.has("native/plist-purpose-strings")).toBe(false);
    expect(ran.has("ai/shell-app-rule")).toBe(false); // needs ai-routes AND store-shell
    expect(ran.has("brand/no-will")).toBe(true); // brand always runs
    expect(ran.has("ratelimit/spend-routes")).toBe(true);
    expect(report.profiles).toContain("brand");
  });
  it("ruleApplies: any listed profile, or all of them when required", () => {
    const set = (...p: Profile[]) => new Set(p);
    const r = RULES.find((x) => x.id === "ai/shell-app-rule")!;
    expect(ruleApplies(r, set("ai-routes"))).toBe(false);
    expect(ruleApplies(r, set("ai-routes", "store-shell"))).toBe(true);
  });
});

describe("allowlist", () => {
  it("a reviewed entry with a reason clears the finding and is reported as allowed", () => {
    const report = checkConformance({ ...fail, allow: [{ rule: "ui/fixed-overlay-portals", file: "components/Drawer.tsx", reason: "Rendered only at the page root, never under a transformed ancestor." }] });
    const r = report.results.find((x) => x.rule === "ui/fixed-overlay-portals")!;
    expect(r.status).toBe("pass");
    expect(r.allowed).toHaveLength(1);
    expect(report.allowProblems).toEqual([]);
  });
  it("an entry without a real reason does not count and is itself a problem", () => {
    const report = checkConformance({ ...fail, allow: [{ rule: "ui/fixed-overlay-portals", file: "components/Drawer.tsx", reason: "ok" }] });
    expect(report.results.find((x) => x.rule === "ui/fixed-overlay-portals")!.status).toBe("fail");
    expect(report.allowProblems.join()).toMatch(/needs a written reason/);
  });
  it("a stale entry (matches nothing) and an unknown rule are problems", () => {
    const report = checkConformance({ ...pass, allow: [{ rule: "ui/fixed-overlay-portals", file: "components/Gone.tsx", reason: "This file was deleted long ago, entry left behind." }, { rule: "nope/rule", file: "x", reason: "a reason that is long enough" }] });
    expect(report.allowProblems.join("\n")).toMatch(/stale allow entry: ui\/fixed-overlay-portals · components\/Gone\.tsx/);
    expect(report.allowProblems.join("\n")).toMatch(/unknown rule nope\/rule/);
  });
  it("count rules require the exact reviewed hits; a changed count fails with the old counts", () => {
    const ok = checkConformance({ ...fail, allow: [{ rule: "shell/commerce-free", file: "components/Pricing.tsx", reason: "Marketing card, rendered only on the public site.", hits: { upgrade: 1, "/pricing": 1, "$29/mo": 1, "free trial": 1 } }] });
    expect(ok.results.find((x) => x.rule === "shell/commerce-free")!.status).toBe("pass");
    const changed = checkConformance({ ...fail, allow: [{ rule: "shell/commerce-free", file: "components/Pricing.tsx", reason: "Marketing card, rendered only on the public site.", hits: { upgrade: 1 } }] });
    const r = changed.results.find((x) => x.rule === "shell/commerce-free")!;
    expect(r.status).toBe("fail");
    expect(r.findings[0].message).toMatch(/reviewed hits were/);
  });
  it("a folder entry (dir/**) covers every file under it", () => {
    const report = checkConformance({ ...fail, allow: [{ rule: "brand/no-will", file: "components/**", reason: "Internal TTS voice ids only in this test folder." }] });
    expect(report.results.find((x) => x.rule === "brand/no-will")!.findings.map((f) => f.file)).toEqual(["app/api/chat/route.ts"]);
  });
  it("severity overrides: off, and a warn rule raised to error", () => {
    const report = checkConformance({ ...fail, severity: { "ui/fixed-overlay-portals": "off", "platform/local-copies": "error" } });
    expect(report.results.find((x) => x.rule === "ui/fixed-overlay-portals")!.status).toBe("off");
    expect(report.results.find((x) => x.rule === "platform/local-copies")!.status).toBe("fail");
  });
});

describe("heuristics", () => {
  it('"Will" as a name, never the modal verb', () => {
    for (const s of ["Will", "Hey Will", "Ask Will anything", "Will's notes", "Will: here is your brief", "Will here — ready?", "You are Will, the assistant", "I'm Will."]) expect(willNameIn(s), s).toBe(true);
    for (const s of ["Will you need help?", "This will be saved.", "Will it rain?", "Your plan will renew.", "Goodwill", "will", "Thanks, we will call", "with Will be"]) expect(willNameIn(s), s).toBe(false);
  });
  it("commerce scan reads user-visible text, not identifiers, API paths or query columns", () => {
    const ctx = new Ctx({ root: join(FIX, "pass"), platformConfig: passConfig }, passConfig, ["store-shell"]);
    expect(commerceHits(ctx, "components/PlanCard.tsx")).toEqual({ "/pricing": 1, upgrade: 1, "$29/mo": 1 });
    expect(commerceHits(ctx, "app/api/stripe/checkout/route.ts")).toEqual({});
  });
  it("migration replay honours comments, drops and renames", () => {
    const ctx = new Ctx({ root: join(FIX, "pass"), platformConfig: passConfig }, passConfig, ["web"]);
    const t = replayMigrations(ctx);
    expect([...t.keys()]).toEqual(["notes"]);
    expect([...t.get("notes")!.ownerCols]).toEqual(["user_id"]);
    expect(t.get("notes")!.rls).toBe(true);
  });
  it("formatReport lists every rule and each finding with its fix", () => {
    const text = formatReport(checkConformance(fail));
    expect(text).toMatch(/^FailShift — Shift family conformance/);
    expect(text).toContain("FAIL  shell/commerce-free");
    expect(text).toContain("fix: ");
  });
});
