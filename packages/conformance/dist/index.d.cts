import { R as Rule, C as ConformanceOptions } from './check-BZP-zIOx.cjs';
export { A as AllowEntry, a as ConformancePaths, b as ConformanceReport, F as Finding, M as MIN_REASON, P as Profile, c as RuleOutput, d as RuleResult, S as Severity, e as checkConformance, f as defaultProfiles, g as formatFindings, h as formatReport, r as ruleApplies } from './check-BZP-zIOx.cjs';
import '@allshift/platform/config';
import 'typescript';

/** Every family rule, in report order. Adding a rule here turns every product red until it complies. */
declare const RULES: Rule[];

declare function runFamilyConformance(opts: ConformanceOptions): void;

export { ConformanceOptions, RULES, Rule, runFamilyConformance };
