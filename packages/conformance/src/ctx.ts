/**
 * The scanning context every rule receives: file walking, cached reads and TypeScript
 * ASTs, route discovery, import resolution and the user-visible-strings walker.
 * Test-only by nature: it reads the file system and is never imported by an app.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, posix, relative, sep } from "node:path";
import ts from "typescript";
import type { PlatformConfig } from "@allshift/platform/config";
import type { ConformanceOptions, ConformancePaths, Profile } from "./types";

const SKIP_DIRS = new Set(["node_modules", ".next", "dist", "build", ".git", "coverage", ".vercel", ".turbo", "ios", "android", ".expo", "out", "public", "__snapshots__", ".claude"]);
const CODE_RE = /\.(?:tsx?|jsx?|mjs|cjs)$/;
const TEST_RE = /(?:\.test|\.spec)\.[cm]?[jt]sx?$|(?:^|\/)(?:__tests__|__mocks__|tests?|e2e|fixtures|__fixtures__)\//;

export const toPosix = (p: string) => p.split(sep).join("/");

export interface StringHit {
  text: string;
  line: number;
  /** "jsx-text" | "string" | "template" | "attr:<name>" */
  kind: string;
  /** The enclosing call's callee text, when the string is a direct call argument. */
  callee?: string;
  /** "prop:<name>" (object property value), "compare" (=== / !== operand) or "case" (switch case). */
  context?: string;
}

export class Ctx {
  readonly root: string;
  readonly mobileRoot: string | null;
  readonly config: PlatformConfig;
  readonly opts: ConformanceOptions;
  readonly profiles: ReadonlySet<Profile>;
  readonly paths: ConformancePaths;
  private textCache = new Map<string, string | null>();
  private sfCache = new Map<string, ts.SourceFile>();
  private walkCache = new Map<string, string[]>();

  constructor(opts: ConformanceOptions, config: PlatformConfig, profiles: Profile[]) {
    this.root = opts.root;
    this.mobileRoot = opts.mobileRoot ?? null;
    this.config = config;
    this.opts = opts;
    this.profiles = new Set(profiles);
    this.paths = opts.paths ?? {};
  }

  has(p: Profile): boolean {
    return this.profiles.has(p);
  }

  /** Absolute path for a repo-relative path; "<mobile>/x" resolves under mobileRoot. */
  abs(rel: string): string {
    if (rel.startsWith("<mobile>/")) return join(this.mobileRoot ?? "", rel.slice("<mobile>/".length));
    return join(this.root, rel);
  }

  exists(rel: string): boolean {
    return existsSync(this.abs(rel));
  }

  read(rel: string): string {
    if (!this.textCache.has(rel)) {
      try {
        this.textCache.set(rel, readFileSync(this.abs(rel), "utf8"));
      } catch {
        this.textCache.set(rel, null);
      }
    }
    return this.textCache.get(rel) ?? "";
  }

  sf(rel: string): ts.SourceFile {
    let s = this.sfCache.get(rel);
    if (!s) {
      const kind = /\.tsx$|\.jsx$/.test(rel) ? ts.ScriptKind.TSX : /\.js$|\.mjs$|\.cjs$/.test(rel) ? ts.ScriptKind.JS : ts.ScriptKind.TS;
      s = ts.createSourceFile(rel, this.read(rel), ts.ScriptTarget.Latest, true, kind);
      this.sfCache.set(rel, s);
    }
    return s;
  }

  /** Every code file under a repo-relative folder (recursive), posix-relative to root. Tests excluded unless asked. */
  walk(dir: string, opts: { tests?: boolean; re?: RegExp } = {}): string[] {
    const key = `${dir}|${opts.tests ? 1 : 0}|${opts.re?.source ?? ""}`;
    const hit = this.walkCache.get(key);
    if (hit) return hit;
    const out: string[] = [];
    const base = this.abs(dir);
    const re = opts.re ?? CODE_RE;
    const rec = (d: string) => {
      let names: string[];
      try {
        names = readdirSync(d);
      } catch {
        return;
      }
      for (const n of names) {
        if (SKIP_DIRS.has(n)) continue;
        const full = join(d, n);
        let st;
        try {
          st = statSync(full);
        } catch {
          continue;
        }
        if (st.isDirectory()) rec(full);
        else if (re.test(n)) {
          const rel = dir.startsWith("<mobile>/") || dir === "<mobile>" ? `<mobile>/${toPosix(relative(this.mobileRoot ?? "", full))}` : toPosix(relative(this.root, full));
          if (!opts.tests && TEST_RE.test(rel)) continue;
          if (/\.d\.ts$/.test(n)) continue;
          out.push(rel);
        }
      }
    };
    if (existsSync(base)) {
      if (statSync(base).isDirectory()) rec(base);
      else out.push(toPosix(dir));
    }
    out.sort();
    this.walkCache.set(key, out);
    return out;
  }

  appDirs(): string[] {
    return this.paths.appDirs ?? ["app", "src/app"].filter((d) => this.exists(d));
  }

  /** Product source roots (app + components + lib + hooks …), deduplicated files. */
  sourceFiles(): string[] {
    const dirs = this.paths.sourceDirs ?? Array.from(new Set([...this.appDirs(), "components", "lib", "hooks", "utils", "src", "middleware.ts", "proxy.ts"]));
    return Array.from(new Set(dirs.flatMap((d) => this.walk(d)))).sort();
  }

  /** Mobile source files (app, components, lib, hooks, src). */
  mobileFiles(): string[] {
    if (!this.mobileRoot) return [];
    return Array.from(new Set(["app", "components", "lib", "hooks", "src", "utils"].flatMap((d) => this.walk(`<mobile>/${d}`)))).sort();
  }

  /** API route handlers: Next `<app>/**\/route.ts` plus configured server route folders. */
  routes(): Array<{ file: string; path: string }> {
    const out: Array<{ file: string; path: string }> = [];
    for (const app of this.appDirs()) {
      for (const f of this.walk(app)) {
        if (!/\/route\.[jt]sx?$/.test(f)) continue;
        const rel = f.slice(app.length).replace(/\/route\.[jt]sx?$/, "");
        const path = rel.split("/").filter((s) => s && !/^\(.*\)$/.test(s)).join("/");
        out.push({ file: f, path: `/${path}` });
      }
    }
    for (const d of this.paths.routeDirs ?? []) {
      for (const f of this.walk(d)) out.push({ file: f, path: `/${f.slice(d.length).replace(/\.[jt]sx?$/, "")}` });
    }
    return out;
  }

  /** Pages (<app>/**\/page.tsx) with their URL path. */
  pages(): Array<{ file: string; path: string }> {
    const out: Array<{ file: string; path: string }> = [];
    for (const app of this.appDirs()) {
      for (const f of this.walk(app)) {
        if (!/\/page\.[jt]sx?$/.test(f) && !/^page\.[jt]sx?$/.test(f.slice(app.length + 1))) continue;
        const rel = f.slice(app.length).replace(/\/?page\.[jt]sx?$/, "");
        out.push({ file: f, path: `/${rel.split("/").filter((s) => s && !/^\(.*\)$/.test(s)).join("/")}` });
      }
    }
    return out;
  }

  /** Resolve a local import (relative or "@/…" / "~/…") to a repo file, or null. */
  resolveImport(fromFile: string, spec: string): string | null {
    let base: string | null = null;
    if (spec.startsWith(".")) base = posix.normalize(posix.join(posix.dirname(fromFile), spec));
    else if (spec.startsWith("@/") || spec.startsWith("~/")) {
      const tail = spec.slice(2);
      for (const pre of ["", "src/"]) {
        const cand = this.tryFile(`${pre}${tail}`);
        if (cand) return cand;
      }
      return null;
    } else return null;
    return this.tryFile(base);
  }

  private tryFile(base: string): string | null {
    for (const ext of ["", ".tsx", ".ts", ".jsx", ".js", "/index.tsx", "/index.ts", "/index.js"]) {
      const f = `${base}${ext}`;
      try {
        if (existsSync(this.abs(f)) && statSync(this.abs(f)).isFile()) return f;
      } catch {
        /* next */
      }
    }
    return null;
  }

  /** The file plus its local imports, transitively, up to `depth`. */
  withImports(file: string, depth = 3): string[] {
    const seen = new Set<string>([file]);
    let frontier = [file];
    for (let d = 0; d < depth; d++) {
      const next: string[] = [];
      for (const f of frontier) {
        for (const spec of this.importsOf(f)) {
          const r = this.resolveImport(f, spec);
          if (r && !seen.has(r)) {
            seen.add(r);
            next.push(r);
          }
        }
      }
      frontier = next;
    }
    return Array.from(seen);
  }

  importsOf(file: string): string[] {
    const out: string[] = [];
    const visit = (n: ts.Node) => {
      if ((ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) && n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier)) out.push(n.moduleSpecifier.text);
      else if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword && n.arguments[0] && ts.isStringLiteral(n.arguments[0])) out.push(n.arguments[0].text);
      ts.forEachChild(n, visit);
    };
    visit(this.sf(file));
    return out;
  }

  lineOf(file: string, pos: number): number {
    return this.sf(file).getLineAndCharacterOfPosition(pos).line + 1;
  }

  /**
   * Every string a person could READ in a file: string literals, template text, JSX text
   * and JSX attribute values. Comments, imports, and type positions are skipped.
   */
  strings(file: string): StringHit[] {
    const sf = this.sf(file);
    const out: StringHit[] = [];
    const add = (text: string, node: ts.Node, kind: string) => {
      let callee: string | undefined;
      const p = node.parent;
      if (p && ts.isCallExpression(p) && p.arguments.includes(node as ts.Expression)) callee = p.expression.getText(sf);
      let context: string | undefined;
      if (p && ts.isPropertyAssignment(p) && p.initializer === node) context = `prop:${p.name.getText(sf)}`;
      else if (p && ts.isBinaryExpression(p) && /^(?:===|!==|==|!=)$/.test(p.operatorToken.getText(sf))) context = "compare";
      else if (p && ts.isCaseClause(p)) context = "case";
      out.push({ text, line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1, kind, callee, context });
    };
    const visit = (node: ts.Node) => {
      if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node) || ts.isTypeNode(node)) return;
      if (ts.isJsxAttribute(node)) {
        const name = node.name.getText(sf);
        const init = node.initializer;
        if (init && ts.isStringLiteral(init)) {
          add(init.text, init, `attr:${name}`);
          return;
        }
      }
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) add(node.text, node, "string");
      else if (ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) add(node.text, node, "template");
      else if (ts.isJsxText(node)) {
        const t = node.text.replace(/\s+/g, " ").trim();
        if (t) add(t, node, "jsx-text");
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
    return out;
  }

  /** Is this a client file ("use client" directive or a .tsx component outside app/api)? */
  isClientFile(file: string): boolean {
    const head = this.read(file).slice(0, 400);
    if (/^\s*(?:\/\/[^\n]*\n|\/\*[\s\S]*?\*\/\s*)*["']use client["']/.test(head)) return true;
    return /\.tsx$/.test(file) && !/\/api\//.test(file) && !/\/route\.tsx$/.test(file);
  }

  /** The migrations folder, if any. */
  migrationsDir(): string | null {
    const cands = this.paths.migrations ? [this.paths.migrations] : ["supabase/migrations", "../supabase/migrations", "../../supabase/migrations", "db/migrations", "migrations"];
    for (const c of cands) if (this.exists(c) && statSync(this.abs(c)).isDirectory()) return c;
    return null;
  }

  migrationFiles(): string[] {
    const d = this.migrationsDir();
    if (!d) return [];
    return this.walk(d, { re: /\.sql$/, tests: true });
  }
}

export function dirOf(file: string): string {
  return toPosix(dirname(file));
}
