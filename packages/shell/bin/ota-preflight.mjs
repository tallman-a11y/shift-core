#!/usr/bin/env node
// shift-ota-preflight: refuse to publish an OTA from a checkout that could ship the wrong bundle.
// Run it in the app directory, right before `eas update`:
//   "ota:production": "shift-ota-preflight --branch main && eas update --branch production"
//
// 1. Every node_modules from here up must be REAL, not a junction/symlink. 2026-11-08
//    (RealShift): `eas update` from rs-main-wt (node_modules -> junction -> another
//    checkout) made Metro bundle TWO copies of react + react-native; TestFlight build 23
//    crashed 0.4 s after launch until expo-updates fell back to the embedded bundle.
// 2. No nested react / react-native copy under a linked package (a `file:` link to a
//    workspace package carries its own devDependency copies — same crash). @allshift/shell
//    must be installed from a tarball or the registry, never a directory link, for an OTA.
// 3. Clean working tree on the release branch: what ships is what was reviewed and merged.
//
// Sources: RealShift main scripts/ota-preflight.mjs (walk up, junction check), FundShift
// fix/review 74a5d4c9 (clean tree + release branch). Flags:
//   --branch <name>   release branch (default: main; FundShift uses master)
//   --no-git          skip the git checks (CI that already checked out a tag)
//   --cwd <dir>       app directory (default: process.cwd())
import { existsSync, lstatSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { execSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

/** Every node_modules directory from `start` up to 5 levels. */
export function nodeModulesUp(start, levels = 5) {
  let dir = resolve(start);
  const found = [];
  for (let i = 0; i < levels; i++) {
    const nm = join(dir, "node_modules");
    if (existsSync(nm)) found.push(nm);
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return found;
}

// Node reports Windows junctions as symbolic links too.
const isLink = (p) => {
  try {
    return lstatSync(p).isSymbolicLink();
  } catch {
    return false;
  }
};

const DUP_GUARDED = ["react", "react-native"];

function appDependencies(cwd) {
  try {
    const pkg = JSON.parse(readFileSync(join(cwd, "package.json"), "utf8"));
    return Object.keys({ ...(pkg.dependencies ?? {}) });
  } catch {
    return [];
  }
}

/** Problems with the module tree under `cwd` (no git). Empty = fine. */
export function checkModuleTree(cwd) {
  const problems = [];
  const found = nodeModulesUp(cwd);
  if (found.length === 0) problems.push(`no node_modules found above ${cwd} (run npm ci)`);
  for (const nm of found) {
    if (isLink(nm)) problems.push(`${nm} is a junction/symlink. Metro would bundle duplicate module trees. Publish from a checkout with real node_modules.`);
  }
  if (problems.length) return problems;
  // Only the app's OWN dependencies matter (Metro bundles what the app imports; a sibling
  // workspace that is merely linked in a monorepo root is never bundled).
  const own = new Set(found.map((d) => resolve(d)));
  for (const dep of appDependencies(cwd)) {
    const at = found.map((nm) => join(nm, dep)).find((p) => existsSync(p));
    if (!at || !lstatSync(at).isSymbolicLink()) continue;
    const target = realpathSync(at);
    // A linked package resolves its imports from ITS real location: its own node_modules,
    // then every node_modules above it (a monorepo root's devDependencies).
    for (const nested of nodeModulesUp(target, 4)) {
      if (own.has(resolve(nested))) continue;
      for (const g of DUP_GUARDED) {
        if (existsSync(join(nested, g, "package.json"))) {
          problems.push(`${dep} is a link into ${target}; ${join(nested, g)} would be bundled next to the app's own ${g}. Install it from a tarball or the registry before an OTA.`);
        }
      }
    }
  }
  return problems;
}

/** Problems with the git state. Empty = fine. */
export function checkGit(cwd, branch) {
  const problems = [];
  let current = "";
  let dirty = "";
  try {
    current = execSync("git rev-parse --abbrev-ref HEAD", { cwd, encoding: "utf8" }).trim();
    dirty = execSync("git status --porcelain", { cwd, encoding: "utf8" }).trim();
  } catch {
    return ["not a git checkout"];
  }
  if (current !== branch) problems.push(`on branch "${current}"; OTAs publish from ${branch} only`);
  if (dirty) problems.push("working tree has uncommitted changes; publish from a clean clone");
  return problems;
}

export function parseArgs(argv) {
  const opts = { branch: "main", git: true, cwd: process.cwd() };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--branch") opts.branch = argv[++i] ?? opts.branch;
    else if (a === "--no-git") opts.git = false;
    else if (a === "--cwd") opts.cwd = resolve(argv[++i] ?? opts.cwd);
  }
  return opts;
}

export function runPreflight(opts) {
  const problems = [...checkModuleTree(opts.cwd), ...(opts.git ? checkGit(opts.cwd, opts.branch) : [])];
  return { ok: problems.length === 0, problems };
}

const invoked = process.argv[1] && (() => {
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return pathToFileURL(process.argv[1]).href === import.meta.url;
  }
})();

if (invoked) {
  const opts = parseArgs(process.argv.slice(2));
  const { ok, problems } = runPreflight(opts);
  if (!ok) {
    for (const p of problems) console.error(`ota-preflight: ${p}`);
    process.exit(1);
  }
  console.log(`ota-preflight: ok (real node_modules, no linked react/react-native${opts.git ? `, clean ${opts.branch}` : ""})`);
}
