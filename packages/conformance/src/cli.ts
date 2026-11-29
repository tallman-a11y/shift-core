#!/usr/bin/env node
/**
 * shift-conformance — run the family checklist outside vitest (dry runs, CI summaries).
 *
 *   shift-conformance --root <web root> --config <config.json> [--mobile <expo root>]
 *                     [--profiles web,store-shell,ai-routes] [--messaging true|false]
 *                     [--allow <allow.json>] [--json] [--verbose]
 *
 * --config is a JSON file holding the definePlatform input. Exit code 1 when an
 * error-severity rule fails.
 */
import { readFileSync } from "node:fs";
import { checkConformance, formatReport } from "./check";
import type { ConformanceOptions, Profile } from "./types";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

const root = arg("root");
const config = arg("config");
if (!root || !config) {
  console.error("usage: shift-conformance --root <dir> --config <config.json> [--mobile <dir>] [--profiles a,b] [--messaging true|false] [--allow <allow.json>] [--json] [--verbose]");
  process.exitCode = 2;
} else {
  const opts: ConformanceOptions = {
    root,
    platformConfig: JSON.parse(readFileSync(config, "utf8")),
    mobileRoot: arg("mobile"),
    profiles: arg("profiles")?.split(",").map((s) => s.trim()) as Profile[] | undefined,
    messaging: arg("messaging") === undefined ? undefined : arg("messaging") === "true",
    allow: arg("allow") ? JSON.parse(readFileSync(arg("allow")!, "utf8")) : undefined,
    paths: arg("paths") ? JSON.parse(readFileSync(arg("paths")!, "utf8")) : undefined,
  };
  const report = checkConformance(opts);
  console.log(process.argv.includes("--json") ? JSON.stringify(report, null, 2) : formatReport(report, { verbose: process.argv.includes("--verbose") }));
  if (report.failing.length) process.exitCode = 1;
}
