/**
 * @allshift/conformance — the Shift family checklist as a test kit.
 *
 * A product adds ONE test file:
 *
 *   // conformance.test.ts
 *   import { runFamilyConformance } from "@allshift/conformance";
 *   import { platform } from "@/lib/platform";
 *   runFamilyConformance({ root: process.cwd(), platformConfig: platform, mobileRoot: "../mobile", allow: [...] });
 *
 * and gets every family rule as a vitest test: errors fail the suite, warnings print.
 * When shift-core adds a rule, every product goes red until it complies (or allowlists
 * the exception with a written reason).
 */
import { describe, expect, it } from "vitest";
import { checkConformance, formatFindings } from "./check";
import type { ConformanceOptions } from "./types";

export { checkConformance, defaultProfiles, formatFindings, formatReport, MIN_REASON, ruleApplies } from "./check";
export { RULES } from "./rules";
export type * from "./types";

export function runFamilyConformance(opts: ConformanceOptions): void {
  const report = checkConformance(opts);
  describe(`Shift family conformance — ${report.product} (${report.profiles.join(", ")})`, () => {
    it("allowlist entries carry written reasons and are not stale", () => {
      expect(report.allowProblems, report.allowProblems.join("\n")).toEqual([]);
    });
    for (const r of report.results) {
      const title = `${r.rule} — ${r.title}`;
      if (r.status === "off") {
        it.skip(`${title} (turned off)`, () => {});
      } else if (r.status === "skip") {
        it.skip(`${title} (${r.skipped})`, () => {});
      } else if (r.status === "warn") {
        it(`${title} [warn: ${r.findings.length}]`, () => {
          console.warn(formatFindings(r));
        });
      } else {
        it(title, () => {
          if (r.findings.length) throw new Error(formatFindings(r));
        });
      }
    }
  });
}
