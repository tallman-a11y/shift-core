import type { PlatformConfig, PlatformConfigInput } from "@allshift/platform/config";
import type { Ctx } from "./ctx";

/**
 * Rule profiles — a product opts into the ones that fit (GroundShift runs web + ai-routes
 * today, native-app when the driver app ships). `brand` always runs: everything outward
 * bans "Will" and uses the one support inbox.
 */
export type Profile = "brand" | "web" | "store-shell" | "ai-routes" | "native-app";

export type Severity = "error" | "warn";

export interface Finding {
  rule: string;
  /** Repo-relative posix path (or "<platformConfig>" / "<mobile>/..."). */
  file: string;
  line?: number;
  message: string;
  /** What to do about it, in one sentence. */
  fix: string;
  /** For count-based rules (shell commerce): term → count in this file. */
  hits?: Record<string, number>;
}

export interface Rule {
  id: string;
  title: string;
  profiles: Profile[];
  /** All listed profiles must be active (default: any one of them). */
  requireAllProfiles?: boolean;
  severity: Severity;
  /** Why the rule exists — shown in the report and the docs. */
  why: string;
  run(ctx: Ctx): RuleOutput;
}

export interface RuleOutput {
  findings: Finding[];
  /** Set when the rule could not apply (nothing to check, or not configured). */
  skipped?: string;
  /** Non-failing notes for the drift report. */
  info?: string[];
}

/** One reviewed exception. A written reason is REQUIRED (≥ 15 characters). */
export interface AllowEntry {
  rule: string;
  /** Repo-relative posix path; a trailing "/**" allows a whole folder. */
  file: string;
  reason: string;
  /** Only findings whose message contains this text. */
  match?: string;
  /** Count rules: the exact term counts reviewed for this file. Any change fails, so the list never goes stale. */
  hits?: Record<string, number>;
}

export interface ConformancePaths {
  /** Next app directories. Default: whichever of "app", "src/app" exist. */
  appDirs?: string[];
  /** Source roots scanned for code rules. Default: app dirs + components, lib, hooks, utils, src. */
  sourceDirs?: string[];
  /** Surfaces the store shell can reach by client navigation (commerce scan). Default: app dirs + components + hooks, minus marketing. */
  shellReachable?: string[];
  /** Marketing-only folders the shell never shows (excluded from the commerce scan). */
  marketing?: string[];
  /** Extra route files for non-Next servers (GroundShift backend), as folder prefixes + suffix, e.g. ["src/routes/"]. */
  routeDirs?: string[];
  /** Login pages (Privacy + Terms must be reachable). Default: every <app>/**\/login/page.tsx. */
  loginPages?: string[];
  /** Account / settings pages (Privacy + Terms must be reachable). Default: every <app>/**\/settings/page.tsx and account/page.tsx. */
  accountPages?: string[];
  /** The account deletion API route path, e.g. "/api/account/delete". */
  deletionRoute?: string;
  /** supabase/migrations folder. Default "supabase/migrations" (also tried one and two levels up). */
  migrations?: string;
  /** Files allowed to call an email / SMS provider directly (the single send gate). */
  sendGates?: string[];
}

export interface ConformanceOptions {
  /** The product's web root (where app/ or src/app/ lives). */
  root: string;
  /** The product's definePlatform(...) result, or the raw input (validated by the kit). */
  platformConfig: PlatformConfig | PlatformConfigInput;
  /** The product's Expo app root, when it has one (native-app profile). */
  mobileRoot?: string;
  /** Default: brand + web + store-shell + ai-routes (+ native-app when mobileRoot is set). */
  profiles?: Profile[];
  allow?: AllowEntry[];
  /** Raise/lower a rule, or turn it off (still reported as off). */
  severity?: Record<string, Severity | "off">;
  paths?: ConformancePaths;
  /** The product has user↔user messaging (tenant threads, client portal): report + block are required. */
  messaging?: boolean;
  /** Export-coverage (privacy/export-coverage): the product's export map, statically compared with migrations. */
  privacy?: { exportTables: Record<string, string>; excluded: Record<string, string> };
}

export interface RuleResult {
  rule: string;
  title: string;
  severity: Severity | "off";
  status: "pass" | "fail" | "warn" | "skip" | "off";
  findings: Finding[];
  allowed: Array<{ finding: Finding; reason: string }>;
  skipped?: string;
  info?: string[];
  why: string;
}

export interface ConformanceReport {
  product: string;
  root: string;
  profiles: Profile[];
  results: RuleResult[];
  /** Allowlist entries without a real reason, or that matched nothing (stale). */
  allowProblems: string[];
  /** Rule ids that failed at error severity. */
  failing: string[];
}
