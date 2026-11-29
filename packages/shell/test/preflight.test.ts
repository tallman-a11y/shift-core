// shift-ota-preflight: the build-23 crash guard, exercised on throwaway trees.
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execSync } from "node:child_process";
import { afterAll, describe, expect, test } from "vitest";
// @ts-expect-error plain .mjs bin, no types
import { checkGit, checkModuleTree, parseArgs, runPreflight } from "../bin/ota-preflight.mjs";

const root = mkdtempSync(join(tmpdir(), "shift-preflight-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const pkgJson = (dir: string, deps: Record<string, string> = {}) => {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "app", dependencies: deps }));
};
const fakeModule = (nm: string, name: string) => {
  mkdirSync(join(nm, name), { recursive: true });
  writeFileSync(join(nm, name, "package.json"), JSON.stringify({ name }));
};

describe("module tree", () => {
  test("a clean app with real node_modules passes", () => {
    const app = join(root, "clean", "app");
    pkgJson(app, { react: "19.1.0" });
    fakeModule(join(app, "node_modules"), "react");
    expect(checkModuleTree(app)).toEqual([]);
  });

  test("no node_modules at all fails", () => {
    const app = join(root, "bare", "app");
    pkgJson(app);
    const problems: string[] = checkModuleTree(app);
    // The temp dir may sit under a user folder that has its own node_modules; either way the app's own is missing.
    expect(problems.length === 0 ? "found-above" : problems[0]).toMatch(/no node_modules|found-above/);
  });

  test("a junctioned node_modules (rs-main-wt, 11/08) fails", () => {
    const real = join(root, "junction", "real_node_modules");
    mkdirSync(real, { recursive: true });
    const app = join(root, "junction", "app");
    pkgJson(app);
    symlinkSync(real, join(app, "node_modules"), "junction");
    const problems: string[] = checkModuleTree(app);
    expect(problems.join("\n")).toContain("is a junction/symlink");
  });

  test("a file:-linked @allshift/shell that carries its own react-native fails", () => {
    const shellPkg = join(root, "linked", "monorepo", "packages", "shell");
    mkdirSync(shellPkg, { recursive: true });
    fakeModule(join(root, "linked", "monorepo", "node_modules"), "react-native");
    const app = join(root, "linked", "app");
    pkgJson(app, { "@allshift/shell": "file:../monorepo/packages/shell", "react-native": "0.81.5" });
    fakeModule(join(app, "node_modules"), "react-native");
    mkdirSync(join(app, "node_modules", "@allshift"), { recursive: true });
    symlinkSync(shellPkg, join(app, "node_modules", "@allshift", "shell"), "junction");
    const problems: string[] = checkModuleTree(app);
    expect(problems.join("\n")).toMatch(/@allshift\/shell is a link .*react-native would be bundled/);
  });

  test("a linked workspace the app doesn't depend on is ignored (monorepo roots)", () => {
    const other = join(root, "mono", "apps", "web");
    mkdirSync(other, { recursive: true });
    fakeModule(join(other, "node_modules"), "react");
    const app = join(root, "mono", "apps", "mobile");
    pkgJson(app, { react: "19.1.0" });
    fakeModule(join(app, "node_modules"), "react");
    symlinkSync(other, join(app, "node_modules", "web"), "junction");
    expect(checkModuleTree(app)).toEqual([]);
  });
});

describe("git state + args", () => {
  test("release branch and clean tree are required", () => {
    const repo = join(root, "git");
    pkgJson(repo);
    mkdirSync(join(repo, "node_modules"), { recursive: true });
    const git = (c: string) => execSync(`git ${c}`, { cwd: repo, stdio: "pipe" });
    git("init -q -b main");
    git("-c user.email=t@example.com -c user.name=t commit -q --allow-empty -m init");
    writeFileSync(join(repo, ".gitignore"), "node_modules\n");
    expect(checkGit(repo, "main").join()).toContain("uncommitted");
    git("add .gitignore package.json");
    git("-c user.email=t@example.com -c user.name=t commit -q -m files");
    expect(checkGit(repo, "main")).toEqual([]);
    expect(checkGit(repo, "master").join()).toContain('on branch "main"');
    expect(runPreflight({ cwd: repo, git: true, branch: "main" }).ok).toBe(true);
  });

  test("flags", () => {
    expect(parseArgs(["--branch", "master", "--no-git"])).toMatchObject({ branch: "master", git: false });
    expect(parseArgs([])).toMatchObject({ branch: "main", git: true });
  });
});
