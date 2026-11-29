/**
 * The engine: run every rule for the active profiles, apply the reviewed allowlist, and
 * report. Pure apart from reading the product's files; no vitest import (the CLI and the
 * dry run use this directly).
 */
import { definePlatform, validatePlatformConfig, type PlatformConfig, type PlatformConfigInput } from "@allshift/platform/config";
import { Ctx } from "./ctx";
import { RULES } from "./rules";
import type { AllowEntry, ConformanceOptions, ConformanceReport, Finding, Profile, Rule, RuleResult } from "./types";

export const MIN_REASON = 15;

export function defaultProfiles(opts: Pick<ConformanceOptions, "mobileRoot">): Profile[] {
  return ["brand", "web", "store-shell", "ai-routes", ...(opts.mobileRoot ? (["native-app"] as Profile[]) : [])];
}

function resolveConfig(c: PlatformConfig | PlatformConfigInput): PlatformConfig {
  if ((c as PlatformConfig).__platform) return c as PlatformConfig;
  if (validatePlatformConfig(c).length) {
    // Keep running so every other rule still reports; config/valid carries the problems.
    const raw = c as PlatformConfigInput;
    return definePlatform({
      product: { name: raw.product?.name || "Product", slug: /^[a-z][a-z0-9-]*$/.test(raw.product?.slug ?? "") ? raw.product.slug : "product" },
      shell: { uaToken: /^[A-Za-z][A-Za-z0-9]*App$/.test(raw.shell?.uaToken ?? "") ? raw.shell.uaToken : "ProductApp", cookie: /^[a-z][a-z0-9_]*$/.test(raw.shell?.cookie ?? "") ? raw.shell.cookie : "x_shell", bridgePrefix: /^[a-z]{2,4}$/.test(raw.shell?.bridgePrefix ?? "") ? raw.shell.bridgePrefix : "xx" },
      hosts: { canonical: "example.com" },
      supportEmail: "support@allshiftai.com",
    });
  }
  return definePlatform(c as PlatformConfigInput);
}

export function ruleApplies(rule: Rule, profiles: ReadonlySet<Profile>): boolean {
  return rule.requireAllProfiles ? rule.profiles.every((p) => profiles.has(p)) : rule.profiles.some((p) => profiles.has(p));
}

function fileMatches(pattern: string, file: string): boolean {
  if (pattern === file) return true;
  if (pattern.endsWith("/**")) return file.startsWith(pattern.slice(0, -2));
  return false;
}

function sameHits(a: Record<string, number> | undefined, b: Record<string, number>): boolean {
  const ka = Object.keys(a ?? {}).sort();
  const kb = Object.keys(b).sort();
  return ka.length === kb.length && ka.every((k, i) => k === kb[i] && a![k] === b[k]);
}

/** Run the family checklist against one product. */
export function checkConformance(opts: ConformanceOptions, rules: Rule[] = RULES): ConformanceReport {
  const profiles = Array.from(new Set<Profile>(["brand", ...(opts.profiles ?? defaultProfiles(opts))]));
  const config = resolveConfig(opts.platformConfig);
  const ctx = new Ctx(opts, config, profiles);
  const allow = opts.allow ?? [];
  const used = new Set<AllowEntry>();
  const allowProblems: string[] = [];

  for (const a of allow) {
    if (!a.reason || a.reason.trim().length < MIN_REASON) allowProblems.push(`allow entry ${a.rule} · ${a.file} needs a written reason (≥ ${MIN_REASON} characters) — say why it can never reach a user`);
    if (!rules.some((r) => r.id === a.rule)) allowProblems.push(`allow entry names unknown rule ${a.rule}`);
  }

  const results: RuleResult[] = [];
  for (const rule of rules) {
    if (!ruleApplies(rule, ctx.profiles)) continue;
    const override = opts.severity?.[rule.id];
    const severity = override ?? rule.severity;
    const base = { rule: rule.id, title: rule.title, severity, why: rule.why };
    if (severity === "off") {
      results.push({ ...base, status: "off", findings: [], allowed: [] });
      continue;
    }
    let out;
    try {
      out = rule.run(ctx);
    } catch (e) {
      out = { findings: [{ rule: rule.id, file: ".", message: `the rule crashed: ${e instanceof Error ? e.message : String(e)}`, fix: "Report this to shift-core (packages/conformance)." }] };
    }
    const findings: Finding[] = [];
    const allowed: RuleResult["allowed"] = [];
    for (const f of out.findings) {
      const entry = allow.find((a) => a.rule === rule.id && fileMatches(a.file, f.file) && (!a.match || f.message.includes(a.match)) && (!a.hits || !f.hits || sameHits(a.hits, f.hits)) && a.reason && a.reason.trim().length >= MIN_REASON);
      if (entry) {
        used.add(entry);
        allowed.push({ finding: f, reason: entry.reason });
      } else {
        const stale = allow.find((a) => a.rule === rule.id && fileMatches(a.file, f.file) && a.hits && f.hits && !sameHits(a.hits, f.hits));
        if (stale) {
          used.add(stale);
          findings.push({ ...f, message: `${f.message} — the reviewed hits were ${JSON.stringify(stale.hits)}; review the change and update the allow entry` });
        } else findings.push(f);
      }
    }
    const status: RuleResult["status"] = out.skipped && !out.findings.length ? "skip" : findings.length === 0 ? "pass" : severity === "error" ? "fail" : "warn";
    results.push({ ...base, status, findings, allowed, skipped: out.skipped, info: out.info });
  }

  for (const a of allow) {
    const ran = results.some((r) => r.rule === a.rule && r.status !== "off" && r.status !== "skip");
    if (ran && !used.has(a)) allowProblems.push(`stale allow entry: ${a.rule} · ${a.file} matches nothing any more — delete it`);
  }

  return {
    product: config.product.name,
    root: opts.root,
    profiles,
    results,
    allowProblems,
    failing: results.filter((r) => r.status === "fail").map((r) => r.rule),
  };
}

/** A human report: one line per rule, then every finding with its fix. */
export function formatReport(report: ConformanceReport, opts: { verbose?: boolean } = {}): string {
  const icon = { pass: "PASS", fail: "FAIL", warn: "WARN", skip: "SKIP", off: "OFF " } as const;
  const lines = [`${report.product} — Shift family conformance (${report.profiles.join(", ")})`];
  for (const r of report.results) {
    lines.push(`  ${icon[r.status]}  ${r.rule}${r.findings.length ? ` (${r.findings.length})` : ""}${r.allowed.length ? ` [${r.allowed.length} allowed]` : ""}${r.skipped ? ` — ${r.skipped}` : ""}`);
  }
  for (const r of report.results) {
    if (!r.findings.length) continue;
    lines.push("", `${r.rule} — ${r.title}`, `  why: ${r.why}`);
    const shown = opts.verbose ? r.findings : r.findings.slice(0, 40);
    for (const f of shown) lines.push(`  • ${f.file}${f.line ? `:${f.line}` : ""} — ${f.message}`, `      fix: ${f.fix}`);
    if (shown.length < r.findings.length) lines.push(`  … ${r.findings.length - shown.length} more`);
  }
  if (report.allowProblems.length) lines.push("", "allowlist:", ...report.allowProblems.map((p) => `  • ${p}`));
  return lines.join("\n");
}

/** Format one rule's findings as a test failure message. */
export function formatFindings(r: RuleResult): string {
  return [`${r.rule}: ${r.title}`, `why: ${r.why}`, ...r.findings.map((f) => `• ${f.file}${f.line ? `:${f.line}` : ""} — ${f.message}\n    fix: ${f.fix}`)].join("\n");
}
