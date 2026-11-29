import { PlatformConfig, PlatformConfigInput } from '@allshift/platform/config';
import ts from 'typescript';

interface StringHit {
    text: string;
    line: number;
    /** "jsx-text" | "string" | "template" | "attr:<name>" */
    kind: string;
    /** The enclosing call's callee text, when the string is a direct call argument. */
    callee?: string;
    /** "prop:<name>" (object property value), "compare" (=== / !== operand) or "case" (switch case). */
    context?: string;
}
declare class Ctx {
    readonly root: string;
    readonly mobileRoot: string | null;
    readonly config: PlatformConfig;
    readonly opts: ConformanceOptions;
    readonly profiles: ReadonlySet<Profile>;
    readonly paths: ConformancePaths;
    private textCache;
    private sfCache;
    private walkCache;
    constructor(opts: ConformanceOptions, config: PlatformConfig, profiles: Profile[]);
    has(p: Profile): boolean;
    /** Absolute path for a repo-relative path; "<mobile>/x" resolves under mobileRoot. */
    abs(rel: string): string;
    exists(rel: string): boolean;
    read(rel: string): string;
    sf(rel: string): ts.SourceFile;
    /** Every code file under a repo-relative folder (recursive), posix-relative to root. Tests excluded unless asked. */
    walk(dir: string, opts?: {
        tests?: boolean;
        re?: RegExp;
    }): string[];
    appDirs(): string[];
    /** Product source roots (app + components + lib + hooks …), deduplicated files. */
    sourceFiles(): string[];
    /** Mobile source files (app, components, lib, hooks, src). */
    mobileFiles(): string[];
    /** API route handlers: Next `<app>/**\/route.ts` plus configured server route folders. */
    routes(): Array<{
        file: string;
        path: string;
    }>;
    /** Pages (<app>/**\/page.tsx) with their URL path. */
    pages(): Array<{
        file: string;
        path: string;
    }>;
    /** Resolve a local import (relative or "@/…" / "~/…") to a repo file, or null. */
    resolveImport(fromFile: string, spec: string): string | null;
    private tryFile;
    /** The file plus its local imports, transitively, up to `depth`. */
    withImports(file: string, depth?: number): string[];
    importsOf(file: string): string[];
    lineOf(file: string, pos: number): number;
    /**
     * Every string a person could READ in a file: string literals, template text, JSX text
     * and JSX attribute values. Comments, imports, and type positions are skipped.
     */
    strings(file: string): StringHit[];
    /** Is this a client file ("use client" directive or a .tsx component outside app/api)? */
    isClientFile(file: string): boolean;
    /** The migrations folder, if any. */
    migrationsDir(): string | null;
    migrationFiles(): string[];
}

/**
 * Rule profiles — a product opts into the ones that fit (GroundShift runs web + ai-routes
 * today, native-app when the driver app ships). `brand` always runs: everything outward
 * bans "Will" and uses the one support inbox.
 */
type Profile = "brand" | "web" | "store-shell" | "ai-routes" | "native-app";
type Severity = "error" | "warn";
interface Finding {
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
interface Rule {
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
interface RuleOutput {
    findings: Finding[];
    /** Set when the rule could not apply (nothing to check, or not configured). */
    skipped?: string;
    /** Non-failing notes for the drift report. */
    info?: string[];
}
/** One reviewed exception. A written reason is REQUIRED (≥ 15 characters). */
interface AllowEntry {
    rule: string;
    /** Repo-relative posix path; a trailing "/**" allows a whole folder. */
    file: string;
    reason: string;
    /** Only findings whose message contains this text. */
    match?: string;
    /** Count rules: the exact term counts reviewed for this file. Any change fails, so the list never goes stale. */
    hits?: Record<string, number>;
}
interface ConformancePaths {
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
interface ConformanceOptions {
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
    privacy?: {
        exportTables: Record<string, string>;
        excluded: Record<string, string>;
    };
}
interface RuleResult {
    rule: string;
    title: string;
    severity: Severity | "off";
    status: "pass" | "fail" | "warn" | "skip" | "off";
    findings: Finding[];
    allowed: Array<{
        finding: Finding;
        reason: string;
    }>;
    skipped?: string;
    info?: string[];
    why: string;
}
interface ConformanceReport {
    product: string;
    root: string;
    profiles: Profile[];
    results: RuleResult[];
    /** Allowlist entries without a real reason, or that matched nothing (stale). */
    allowProblems: string[];
    /** Rule ids that failed at error severity. */
    failing: string[];
}

declare const MIN_REASON = 15;
declare function defaultProfiles(opts: Pick<ConformanceOptions, "mobileRoot">): Profile[];
declare function ruleApplies(rule: Rule, profiles: ReadonlySet<Profile>): boolean;
/** Run the family checklist against one product. */
declare function checkConformance(opts: ConformanceOptions, rules?: Rule[]): ConformanceReport;
/** A human report: one line per rule, then every finding with its fix. */
declare function formatReport(report: ConformanceReport, opts?: {
    verbose?: boolean;
}): string;
/** Format one rule's findings as a test failure message. */
declare function formatFindings(r: RuleResult): string;

export { type AllowEntry as A, type ConformanceOptions as C, type Finding as F, MIN_REASON as M, type Profile as P, type Rule as R, type Severity as S, type ConformancePaths as a, type ConformanceReport as b, type RuleOutput as c, type RuleResult as d, checkConformance as e, defaultProfiles as f, formatFindings as g, formatReport as h, ruleApplies as r };
