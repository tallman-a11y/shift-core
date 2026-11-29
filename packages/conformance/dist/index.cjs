"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/index.ts
var src_exports = {};
__export(src_exports, {
  MIN_REASON: () => MIN_REASON,
  RULES: () => RULES,
  checkConformance: () => checkConformance,
  defaultProfiles: () => defaultProfiles,
  formatFindings: () => formatFindings,
  formatReport: () => formatReport,
  ruleApplies: () => ruleApplies,
  runFamilyConformance: () => runFamilyConformance
});
module.exports = __toCommonJS(src_exports);
var import_vitest = require("vitest");

// src/check.ts
var import_config2 = require("@allshift/platform/config");

// src/ctx.ts
var import_node_fs = require("fs");
var import_node_path = require("path");
var import_typescript = __toESM(require("typescript"), 1);
var SKIP_DIRS = /* @__PURE__ */ new Set(["node_modules", ".next", "dist", "build", ".git", "coverage", ".vercel", ".turbo", "ios", "android", ".expo", "out", "public", "__snapshots__", ".claude"]);
var CODE_RE = /\.(?:tsx?|jsx?|mjs|cjs)$/;
var TEST_RE = /(?:\.test|\.spec)\.[cm]?[jt]sx?$|(?:^|\/)(?:__tests__|__mocks__|tests?|e2e|fixtures|__fixtures__)\//;
var toPosix = (p) => p.split(import_node_path.sep).join("/");
var Ctx = class {
  root;
  mobileRoot;
  config;
  opts;
  profiles;
  paths;
  textCache = /* @__PURE__ */ new Map();
  sfCache = /* @__PURE__ */ new Map();
  walkCache = /* @__PURE__ */ new Map();
  constructor(opts, config, profiles) {
    this.root = opts.root;
    this.mobileRoot = opts.mobileRoot ?? null;
    this.config = config;
    this.opts = opts;
    this.profiles = new Set(profiles);
    this.paths = opts.paths ?? {};
  }
  has(p) {
    return this.profiles.has(p);
  }
  /** Absolute path for a repo-relative path; "<mobile>/x" resolves under mobileRoot. */
  abs(rel) {
    if (rel.startsWith("<mobile>/")) return (0, import_node_path.join)(this.mobileRoot ?? "", rel.slice("<mobile>/".length));
    return (0, import_node_path.join)(this.root, rel);
  }
  exists(rel) {
    return (0, import_node_fs.existsSync)(this.abs(rel));
  }
  read(rel) {
    if (!this.textCache.has(rel)) {
      try {
        this.textCache.set(rel, (0, import_node_fs.readFileSync)(this.abs(rel), "utf8"));
      } catch {
        this.textCache.set(rel, null);
      }
    }
    return this.textCache.get(rel) ?? "";
  }
  sf(rel) {
    let s = this.sfCache.get(rel);
    if (!s) {
      const kind = /\.tsx$|\.jsx$/.test(rel) ? import_typescript.default.ScriptKind.TSX : /\.js$|\.mjs$|\.cjs$/.test(rel) ? import_typescript.default.ScriptKind.JS : import_typescript.default.ScriptKind.TS;
      s = import_typescript.default.createSourceFile(rel, this.read(rel), import_typescript.default.ScriptTarget.Latest, true, kind);
      this.sfCache.set(rel, s);
    }
    return s;
  }
  /** Every code file under a repo-relative folder (recursive), posix-relative to root. Tests excluded unless asked. */
  walk(dir, opts = {}) {
    const key = `${dir}|${opts.tests ? 1 : 0}|${opts.re?.source ?? ""}`;
    const hit = this.walkCache.get(key);
    if (hit) return hit;
    const out = [];
    const base = this.abs(dir);
    const re = opts.re ?? CODE_RE;
    const rec = (d) => {
      let names;
      try {
        names = (0, import_node_fs.readdirSync)(d);
      } catch {
        return;
      }
      for (const n of names) {
        if (SKIP_DIRS.has(n)) continue;
        const full = (0, import_node_path.join)(d, n);
        let st;
        try {
          st = (0, import_node_fs.statSync)(full);
        } catch {
          continue;
        }
        if (st.isDirectory()) rec(full);
        else if (re.test(n)) {
          const rel = dir.startsWith("<mobile>/") || dir === "<mobile>" ? `<mobile>/${toPosix((0, import_node_path.relative)(this.mobileRoot ?? "", full))}` : toPosix((0, import_node_path.relative)(this.root, full));
          if (!opts.tests && TEST_RE.test(rel)) continue;
          if (/\.d\.ts$/.test(n)) continue;
          out.push(rel);
        }
      }
    };
    if ((0, import_node_fs.existsSync)(base)) {
      if ((0, import_node_fs.statSync)(base).isDirectory()) rec(base);
      else out.push(toPosix(dir));
    }
    out.sort();
    this.walkCache.set(key, out);
    return out;
  }
  appDirs() {
    return this.paths.appDirs ?? ["app", "src/app"].filter((d) => this.exists(d));
  }
  /** Product source roots (app + components + lib + hooks …), deduplicated files. */
  sourceFiles() {
    const dirs = this.paths.sourceDirs ?? Array.from(/* @__PURE__ */ new Set([...this.appDirs(), "components", "lib", "hooks", "utils", "src", "middleware.ts", "proxy.ts"]));
    return Array.from(new Set(dirs.flatMap((d) => this.walk(d)))).sort();
  }
  /** Mobile source files (app, components, lib, hooks, src). */
  mobileFiles() {
    if (!this.mobileRoot) return [];
    return Array.from(new Set(["app", "components", "lib", "hooks", "src", "utils"].flatMap((d) => this.walk(`<mobile>/${d}`)))).sort();
  }
  /** API route handlers: Next `<app>/**\/route.ts` plus configured server route folders. */
  routes() {
    const out = [];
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
  pages() {
    const out = [];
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
  resolveImport(fromFile, spec) {
    let base = null;
    if (spec.startsWith(".")) base = import_node_path.posix.normalize(import_node_path.posix.join(import_node_path.posix.dirname(fromFile), spec));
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
  tryFile(base) {
    for (const ext of ["", ".tsx", ".ts", ".jsx", ".js", "/index.tsx", "/index.ts", "/index.js"]) {
      const f = `${base}${ext}`;
      try {
        if ((0, import_node_fs.existsSync)(this.abs(f)) && (0, import_node_fs.statSync)(this.abs(f)).isFile()) return f;
      } catch {
      }
    }
    return null;
  }
  /** The file plus its local imports, transitively, up to `depth`. */
  withImports(file, depth = 3) {
    const seen = /* @__PURE__ */ new Set([file]);
    let frontier = [file];
    for (let d = 0; d < depth; d++) {
      const next = [];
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
  importsOf(file) {
    const out = [];
    const visit = (n) => {
      if ((import_typescript.default.isImportDeclaration(n) || import_typescript.default.isExportDeclaration(n)) && n.moduleSpecifier && import_typescript.default.isStringLiteral(n.moduleSpecifier)) out.push(n.moduleSpecifier.text);
      else if (import_typescript.default.isCallExpression(n) && n.expression.kind === import_typescript.default.SyntaxKind.ImportKeyword && n.arguments[0] && import_typescript.default.isStringLiteral(n.arguments[0])) out.push(n.arguments[0].text);
      import_typescript.default.forEachChild(n, visit);
    };
    visit(this.sf(file));
    return out;
  }
  lineOf(file, pos) {
    return this.sf(file).getLineAndCharacterOfPosition(pos).line + 1;
  }
  /**
   * Every string a person could READ in a file: string literals, template text, JSX text
   * and JSX attribute values. Comments, imports, and type positions are skipped.
   */
  strings(file) {
    const sf = this.sf(file);
    const out = [];
    const add = (text, node, kind) => {
      let callee;
      const p = node.parent;
      if (p && import_typescript.default.isCallExpression(p) && p.arguments.includes(node)) callee = p.expression.getText(sf);
      let context;
      if (p && import_typescript.default.isPropertyAssignment(p) && p.initializer === node) context = `prop:${p.name.getText(sf)}`;
      else if (p && import_typescript.default.isBinaryExpression(p) && /^(?:===|!==|==|!=)$/.test(p.operatorToken.getText(sf))) context = "compare";
      else if (p && import_typescript.default.isCaseClause(p)) context = "case";
      out.push({ text, line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1, kind, callee, context });
    };
    const visit = (node) => {
      if (import_typescript.default.isImportDeclaration(node) || import_typescript.default.isExportDeclaration(node) || import_typescript.default.isTypeNode(node)) return;
      if (import_typescript.default.isJsxAttribute(node)) {
        const name = node.name.getText(sf);
        const init = node.initializer;
        if (init && import_typescript.default.isStringLiteral(init)) {
          add(init.text, init, `attr:${name}`);
          return;
        }
      }
      if (import_typescript.default.isStringLiteral(node) || import_typescript.default.isNoSubstitutionTemplateLiteral(node)) add(node.text, node, "string");
      else if (import_typescript.default.isTemplateHead(node) || import_typescript.default.isTemplateMiddle(node) || import_typescript.default.isTemplateTail(node)) add(node.text, node, "template");
      else if (import_typescript.default.isJsxText(node)) {
        const t = node.text.replace(/\s+/g, " ").trim();
        if (t) add(t, node, "jsx-text");
      }
      import_typescript.default.forEachChild(node, visit);
    };
    visit(sf);
    return out;
  }
  /** Is this a client file ("use client" directive or a .tsx component outside app/api)? */
  isClientFile(file) {
    const head = this.read(file).slice(0, 400);
    if (/^\s*(?:\/\/[^\n]*\n|\/\*[\s\S]*?\*\/\s*)*["']use client["']/.test(head)) return true;
    return /\.tsx$/.test(file) && !/\/api\//.test(file) && !/\/route\.tsx$/.test(file);
  }
  /** The migrations folder, if any. */
  migrationsDir() {
    const cands = this.paths.migrations ? [this.paths.migrations] : ["supabase/migrations", "../supabase/migrations", "../../supabase/migrations", "db/migrations", "migrations"];
    for (const c of cands) if (this.exists(c) && (0, import_node_fs.statSync)(this.abs(c)).isDirectory()) return c;
    return null;
  }
  migrationFiles() {
    const d = this.migrationsDir();
    if (!d) return [];
    return this.walk(d, { re: /\.sql$/, tests: true });
  }
};

// src/rules/brand.ts
var import_config = require("@allshift/platform/config");
var FAMILY_SUPPORT_EMAIL = "support@allshiftai.com";
var WILL_NAME_RES = [
  /\b(?:Hey|hey|Hi|hi|Ask|ask|Meet|meet|I'm|I’m|I am|named|called|Talk to|talk to|Tell|tell|Thanks|thanks|Thank you|with|from)\s+Will\b(?!\s+(?:be|you|not|need|have|get|go|see|take|make|help|let|show|keep|send|stay|work|come|start|try|run|appear|continue|only|also|still|now|then|soon|never|always|update|receive|open|happen|load|charge|expire|apply|return|remain|change|include|cost|require|use|create|add|remove|lose|count|sync)\b)/,
  /\bWill(?:'s|’s)\b/,
  /(?:^|[\s"'(\[])Will:\s/,
  /\bWill\s+(?:here|says|said|thinks|noticed|suggests|is listening|is thinking|is typing|is here|speaking)\b/,
  /\b[Yy]ou are Will\b/,
  /\bthe Will (?:assistant|companion|concierge)\b/i
];
function willNameIn(text) {
  if (text.trim() === "Will") return true;
  return WILL_NAME_RES.some((re) => re.test(text));
}
function scanWill(ctx, files, rule) {
  const out = [];
  for (const file of files) {
    for (const s of ctx.strings(file)) {
      if (!willNameIn(s.text)) continue;
      if (/^(?:prop|attr):(?:voice|voiceId|voice_id|voiceName|ttsVoice|tts|speaker_voice)$/.test(s.context ?? s.kind)) continue;
      out.push({
        rule,
        file,
        line: s.line,
        message: `"${s.text.slice(0, 80)}" names the assistant Will`,
        fix: 'The assistant is Shift ("Hey Shift"); Will is internal only. Rename it, or allowlist an internal-only string (a TTS voice id) with the reason.'
      });
    }
  }
  return out;
}
var configValid = {
  id: "config/valid",
  title: "definePlatform config is valid and uses the family support inbox",
  profiles: ["brand"],
  severity: "error",
  why: "Every module reads its product specifics from the config; a typo there silently turns shell detection or IAP grants off.",
  run(ctx) {
    const findings = (0, import_config.validatePlatformConfig)(ctx.opts.platformConfig).map((p) => ({
      rule: "config/valid",
      file: "<platformConfig>",
      message: p,
      fix: "Fix the field in the product's lib/platform.ts definePlatform({...})."
    }));
    if (ctx.config.supportEmail !== FAMILY_SUPPORT_EMAIL) {
      findings.push({
        rule: "config/valid",
        file: "<platformConfig>",
        message: `supportEmail is ${ctx.config.supportEmail}`,
        fix: `All user-facing contact is ${FAMILY_SUPPORT_EMAIL} (family rule).`
      });
    }
    return { findings };
  }
};
var noWill = {
  id: "brand/no-will",
  title: `No "Will" as the assistant's name in outward copy or prompts`,
  profiles: ["brand"],
  severity: "error",
  why: 'The assistant is Shift and the wake word is "Hey Shift" (Tyler 11/13). Will is the internal persona and TTS voice name.',
  run(ctx) {
    const findings = scanWill(ctx, ctx.sourceFiles(), "brand/no-will");
    if (ctx.mobileRoot) findings.push(...scanWill(ctx, ctx.mobileFiles(), "brand/no-will"));
    return { findings };
  }
};
var MAIL_RE = /\b(?:mailto:)?([a-z0-9._%+-]+)@([a-z0-9.-]+\.[a-z]{2,})\b/gi;
var SYSTEM_LOCALS = /^(?:no-?reply|notifications?|notify|alerts?|mail|bounces?|postmaster|mailer|dmarc|system|ops|e?sign|fax|leads?|inbound|reply|replies|hello|team)$/i;
var supportEmail = {
  id: "brand/support-email",
  title: "User-facing contact addresses are the family support inbox",
  profiles: ["brand"],
  severity: "warn",
  why: "All user-facing contact is support@allshiftai.com (family rule); a product-specific inbox nobody reads breaks the App Store support promise.",
  run(ctx) {
    const findings = [];
    const want = ctx.config.supportEmail;
    const files = [...ctx.appDirs().flatMap((d) => ctx.walk(d)), ...ctx.walk("components")].filter((f) => !/\/api\//.test(f));
    for (const file of Array.from(new Set(files))) {
      for (const s of ctx.strings(file)) {
        for (const m of s.text.matchAll(MAIL_RE)) {
          const addr = `${m[1]}@${m[2]}`.toLowerCase();
          if (addr === want || SYSTEM_LOCALS.test(m[1]) || /example\.(?:com|org)$|\.test$|\.local$/.test(m[2])) continue;
          if (!/(?:allshift|realshift|agentshift|fundshift|lendshift|groundshift|ableshift)/.test(m[2])) continue;
          findings.push({ rule: "brand/support-email", file, line: s.line, message: `contact address ${addr}`, fix: `Use ${want} for anything a user can read.` });
        }
      }
    }
    return { findings };
  }
};

// src/rules/shell.ts
var import_typescript2 = __toESM(require("typescript"), 1);
var stampScript = {
  id: "shell/stamp-script",
  title: "The root layout stamps <html data-shell> before hydration",
  profiles: ["store-shell"],
  severity: "error",
  why: "CSS (.commerce hiding) and client code must agree with the server before the first paint, or the shell flashes prices (RealShift 3.1.1).",
  run(ctx) {
    const layouts = ctx.appDirs().map((d) => `${d}/layout.tsx`).filter((f) => ctx.exists(f));
    if (!layouts.length) return { findings: [], skipped: "no root app/layout.tsx" };
    const ok = layouts.some((f) => /SHELL_STAMP_SCRIPT|stampScript|shellStampScript/.test(ctx.read(f)));
    return {
      findings: ok ? [] : [{ rule: "shell/stamp-script", file: layouts[0], message: "the root layout does not inline the shell stamp script", fix: "Add <script dangerouslySetInnerHTML={{ __html: shell.stampScript }} /> to <head> (createShell(config) from @allshift/platform/shell)." }]
    };
  }
};
var noIpadUa = {
  id: "shell/no-ipad-ua",
  title: "Shell detection never matches iPad / iPhone in the UA",
  profiles: ["store-shell"],
  severity: "error",
  why: "iPadOS WKWebView presents a Macintosh UA (Apple WebView law #1), and a real iPhone Safari is not the app.",
  run(ctx) {
    const findings = [];
    for (const file of ctx.sourceFiles()) {
      const src = ctx.read(file);
      if (!/iPad|iPhone/.test(src)) continue;
      const sf = ctx.sf(file);
      const visit = (node, scope) => {
        let name = scope;
        if ((import_typescript2.default.isFunctionDeclaration(node) || import_typescript2.default.isMethodDeclaration(node)) && node.name) name = node.name.getText(sf);
        else if (import_typescript2.default.isVariableDeclaration(node) && import_typescript2.default.isIdentifier(node.name) && node.initializer && (import_typescript2.default.isArrowFunction(node.initializer) || import_typescript2.default.isFunctionExpression(node.initializer))) name = node.name.text;
        if (import_typescript2.default.isRegularExpressionLiteral(node) && /iPad|iPhone/.test(node.text) && name && /shell|native|webview|inapp|isapp|wkweb|standalone/i.test(name)) {
          findings.push({ rule: "shell/no-ipad-ua", file, line: ctx.lineOf(file, node.getStart(sf)), message: `${name}() matches ${node.text}`, fix: "Use createShell(config).isShellUA / isAppleWebViewUA (AppleWebKit && !Safari/), never the device name." });
        }
        import_typescript2.default.forEachChild(node, (c) => visit(c, name));
      };
      visit(sf, null);
    }
    return { findings };
  }
};
var COMMERCE_RE = /\b(upgrade|upgrading|subscribe|subscription|subscriptions|billing|billed|stripe|checkout|founding|free trial|day trial|start your trial|see plans|pick a plan|choose a plan|pricing plans?|per seat)\b|\/pricing\b|\/upgrade\b|\$\d[\d,]*\s*\/\s*mo\b/gi;
var SHELL_GUARD = /\buse(?:Native)?Shell\b|\bisStoreShell\b|\bisShellRequest\b|\bdetectShellClient\b|\buseNativeIap\b|\bnativeIapAvailable\b|\binNativeShell\b|\bisNativeShell\b|\bshell\s*[?&|]|!shell\b|\bclassName=["'{`][^"'}`]*\bcommerce\b|["']commerce["']|data-shell/;
var COPY_PROPS = /^(?:label|title|text|message|description|body|heading|subtitle|cta|placeholder|hint|tooltip|caption|summary|content|error|notice|line|say|speak|prompt)$/i;
var SKIP_ATTRS = /^attr:(?:className|class|key|id|data-[\w-]+|style|type|name|role|method|encType|rel|target|as|variant|size|src)$/;
var SKIP_CALLEES = /(?:^|\.)(?:fetch|select|eq|neq|in|from|rpc|order|is|ilike|like|match|filter|or|update|insert|upsert|headers?\.get|get|has|startsWith|endsWith|includes|test|replace|split|log|warn|error|info|debug|track|capture|require|import|env)$/;
function commerceHits(ctx, file) {
  const hits = {};
  for (const s of ctx.strings(file)) {
    if (SKIP_ATTRS.test(s.kind)) continue;
    if (s.callee && SKIP_CALLEES.test(s.callee)) continue;
    if (s.kind === "string" && /^\/api\//.test(s.text)) continue;
    if (/^[a-z_-]+$/.test(s.text) && (s.context === "compare" || s.context === "case" || s.context?.startsWith("prop:") && !COPY_PROPS.test(s.context.slice(5)))) continue;
    if (s.kind !== "jsx-text" && !/\s/.test(s.text) && /[_.:]|^[a-z]+[A-Z]/.test(s.text) && !/^\/(?:pricing|upgrade)\b/.test(s.text)) continue;
    for (const m of s.text.matchAll(COMMERCE_RE)) {
      const k = m[0].toLowerCase().replace(/\s+/g, " ");
      hits[k] = (hits[k] ?? 0) + 1;
    }
  }
  return hits;
}
function shellReachable(ctx) {
  const marketing = (ctx.paths.marketing ?? ["components/landing", "components/marketing", "app/(marketing)", "src/app/(marketing)", "src/components/landing", "src/components/marketing"]).map((d) => d.replace(/\/$/, "") + "/");
  const roots = ctx.paths.shellReachable ?? [...ctx.appDirs(), "components", "hooks", "src/components", "src/hooks"];
  return Array.from(new Set(roots.flatMap((r) => ctx.walk(r)))).filter((f) => /\.(?:tsx|ts|jsx)$/.test(f) && !/\/api\//.test(f) && !/\/route\.[jt]sx?$/.test(f) && !/(?:^|\/)(?:robots|sitemap|manifest|opengraph-image|twitter-image|icon|apple-icon)\.[jt]sx?$/.test(f)).filter((f) => !marketing.some((m) => f.startsWith(m))).sort();
}
var commerceFree = {
  id: "shell/commerce-free",
  title: "No commerce words reachable in the store shell",
  profiles: ["store-shell"],
  severity: "error",
  why: "App Store 3.1.1 rejected RealShift twice: inside the shell nothing may sell, price, name a plan or say where to buy. Client-side navigation never meets the proxy, so each component must be commerce-free itself.",
  run(ctx) {
    const findings = [];
    let guarded = 0;
    const files = shellReachable(ctx);
    for (const file of files) {
      const hits = commerceHits(ctx, file);
      if (!Object.keys(hits).length) continue;
      const isGuarded = SHELL_GUARD.test(ctx.read(file));
      if (isGuarded) {
        guarded++;
        continue;
      }
      const summary = Object.entries(hits).map(([k, n]) => `${k}\xD7${n}`).join(", ");
      findings.push({
        rule: "shell/commerce-free",
        file,
        message: `renders ${summary} with no shell gate in the file`,
        fix: "Gate the words behind useShell()/isStoreShell() (or the .commerce class), or allowlist the file with the reason they never render in the shell and the exact `hits`.",
        hits
      });
    }
    return { findings, info: [`${files.length} shell-reachable files scanned; ${guarded} carry commerce words behind a shell gate (not failed; review them with the allowlist when tightening).`] };
  }
};
function linksTo(ctx, files, path) {
  const re = new RegExp(`(?:^|https?://[^/"'\`]+)${path}(?:[/?#"'\`]|$)`);
  return files.some((f) => ctx.strings(f).some((s) => re.test(s.text)));
}
function pagesMatching(ctx, configured, re) {
  if (configured) return configured.filter((f) => ctx.exists(f));
  return ctx.pages().filter((p) => re.test(p.path)).map((p) => p.file);
}
var legalReachable = {
  id: "legal/privacy-terms-reachable",
  title: "Privacy and Terms are reachable from the login and account screens",
  profiles: ["store-shell", "native-app"],
  severity: "error",
  why: "App Store 5.1.1(i): the privacy policy (and terms) must be reachable in the app \u2014 on the sign-in screen AND the account screen.",
  run(ctx) {
    const findings = [];
    const mobileApp = ctx.mobileFiles().filter((f) => f.startsWith("<mobile>/app/"));
    const nativeLogin = mobileApp.filter((f) => /\/(?:login|sign-?in)\.tsx$/i.test(f));
    const nativeAccount = mobileApp.filter((f) => /\/(?:profile|account|settings|me)\.tsx$/i.test(f));
    const login = ctx.paths.loginPages ? pagesMatching(ctx, ctx.paths.loginPages, /$^/) : nativeLogin.length ? nativeLogin : pagesMatching(ctx, void 0, /(?:^|\/)(?:login|sign-?in)$/);
    const webAccount = pagesMatching(ctx, ctx.paths.accountPages, /(?:^|\/)(?:settings|account)$/);
    const linksBoth = (page) => ["/privacy", "/terms"].every((p) => linksTo(ctx, ctx.withImports(page, 3), p));
    const account = nativeAccount.some(linksBoth) ? [] : webAccount.length ? webAccount : nativeAccount;
    const info = nativeAccount.some(linksBoth) ? [`account screen: ${nativeAccount.filter(linksBoth).join(", ")}`] : [];
    if (!login.length) findings.push({ rule: "legal/privacy-terms-reachable", file: ctx.appDirs()[0] ?? ".", message: "no login page found", fix: "Set paths.loginPages to the sign-in page(s)." });
    if (!account.length && !info.length) findings.push({ rule: "legal/privacy-terms-reachable", file: ctx.appDirs()[0] ?? ".", message: "no settings/account page found", fix: "Set paths.accountPages to the account screen(s)." });
    for (const page of [...login, ...account]) {
      const files = ctx.withImports(page, 3);
      const missing = ["/privacy", "/terms"].filter((p) => !linksTo(ctx, files, p));
      if (missing.length) {
        findings.push({ rule: "legal/privacy-terms-reachable", file: page, message: `no link to ${missing.join(" or ")} on this page or the components it imports`, fix: "Add Privacy and Terms links (a shared LegalLinks footer) to this screen." });
      }
    }
    return { findings, info };
  }
};
function deletionRoutes(ctx) {
  const want = ctx.paths.deletionRoute;
  return ctx.routes().filter((r) => want ? r.path === want : /\/(?:account\/delete|delete-account|account\/deletion|me\/delete)$/.test(r.path) || /\/account$/.test(r.path) && /export\s+(?:async\s+)?function\s+DELETE/.test(ctx.read(r.file)));
}
var deletionRoute = {
  id: "account/deletion-route",
  title: "An in-app account deletion route exists, accepts the app's Bearer session, and is called from the UI",
  profiles: ["store-shell"],
  severity: "error",
  why: "App Store 5.1.1(v): real, immediate account deletion in the app (cookie or Bearer; Stripe cancel \u2192 storage \u2192 purge \u2192 auth delete).",
  run(ctx) {
    const routes = deletionRoutes(ctx);
    if (!routes.length) return { findings: [{ rule: "account/deletion-route", file: ctx.appDirs()[0] ?? ".", message: "no account deletion API route", fix: "Add POST /api/account/delete (or set paths.deletionRoute)." }] };
    const findings = [];
    for (const r of routes) {
      const src = ctx.read(r.file);
      if (!/export\s+(?:async\s+)?function\s+(?:POST|DELETE)|export\s+const\s+(?:POST|DELETE)\b/.test(src)) findings.push({ rule: "account/deletion-route", file: r.file, message: "the deletion route exports no POST/DELETE handler", fix: "Export POST (or DELETE)." });
      if (!/getAuthedUser|resolveAuthedUser|requireOwner|ownerContext|[Bb]earer|authorization/i.test(src)) findings.push({ rule: "account/deletion-route", file: r.file, message: "the deletion route only reads the cookie session", fix: "Resolve the caller with resolveAuthedUser (cookie OR Bearer) so the native app can delete too." });
    }
    const paths = routes.map((r) => r.path);
    const called = ctx.sourceFiles().concat(ctx.mobileFiles()).some((f) => !f.endsWith("/route.ts") && paths.some((p) => ctx.read(f).includes(p)));
    if (!called) findings.push({ rule: "account/deletion-route", file: routes[0].file, message: `nothing in the UI calls ${paths.join(", ")}`, fix: "Add the Delete account button (account settings) that posts to the route." });
    return { findings };
  }
};
var wallExemptsAccount = {
  id: "account/wall-exempts-account",
  title: "A plan / trial wall keeps account settings, deletion, Privacy, Terms and sign-out reachable",
  profiles: ["store-shell"],
  severity: "error",
  why: "App Store 5.1.1(v): deletion must be reachable behind any paywall (AgentShift 4d2ad07).",
  run(ctx) {
    const global = ["proxy.ts", "middleware.ts", "src/proxy.ts", "src/middleware.ts"];
    const layouts = ctx.appDirs().flatMap((d) => ctx.walk(d)).filter((f) => /\/layout\.tsx?$/.test(f));
    const REDIRECT_TO_WALL = /redirect\s*\(\s*(?:new URL\(\s*)?["'`]\/(?:upgrade|pricing|billing|subscribe|paywall|plans)\b/;
    const walls = Array.from(/* @__PURE__ */ new Set([...global, ...layouts])).filter((f) => ctx.exists(f) && REDIRECT_TO_WALL.test(ctx.read(f)));
    if (!walls.length) return { findings: [], skipped: "no plan/trial wall (no redirect to /upgrade, /pricing \u2026 in the proxy or a layout)" };
    const findings = [];
    const legalPages = ctx.pages().filter((p) => /^\/(?:privacy|terms)$/.test(p.path)).map((p) => p.file);
    for (const f of walls) {
      const text = ctx.withImports(f, 1).map((x) => ctx.read(x)).join("\n");
      const scope = global.includes(f) ? "" : f.replace(/\/layout\.tsx?$/, "/");
      const needs = ["settings|account|delete"];
      for (const lp of legalPages) if (lp.startsWith(scope)) needs.push(lp.includes("privacy") ? "\\/privacy" : "\\/terms");
      const missing = needs.filter((p) => !new RegExp(`["'\`/](?:${p})`).test(text));
      if (missing.length) findings.push({ rule: "account/wall-exempts-account", file: f, message: `the wall never exempts ${missing.map((m) => m.replace(/\\\\/g, "")).join(", ")}`, fix: "Exempt account settings (deletion, export, sign-out) and the legal pages from the wall's redirect (AgentShift src/lib/wall.ts)." });
    }
    return { findings, info: [`walls: ${walls.join(", ")}`] };
  }
};
var nativeSignOut = {
  id: "auth/native-sign-out",
  title: "Client code signs out through the native handshake, never a raw auth.signOut()",
  profiles: ["store-shell"],
  severity: "error",
  why: `Inside the shell a global signOut() revokes the app's native session; the canvas then shows "Couldn't open your canvas (401)" (RealShift 2026-11-08, 3fbf9d0).`,
  run(ctx) {
    const findings = [];
    for (const file of ctx.sourceFiles()) {
      if (!ctx.isClientFile(file)) continue;
      const src = ctx.read(file);
      if (!/\.auth\.signOut\s*\(/.test(src)) continue;
      if (/export\s+(?:async\s+)?function\s+signOutEverywhere|export\s+const\s+signOutEverywhere/.test(src)) continue;
      if (/notifyShellSignOut\s*\(|signOutEverywhere\s*\(|SIGN_OUT_MESSAGE|:signout["'`]/.test(src)) continue;
      const sf = ctx.sf(file);
      const visit = (n) => {
        if (import_typescript2.default.isCallExpression(n) && import_typescript2.default.isPropertyAccessExpression(n.expression) && n.expression.name.text === "signOut" && /\.auth$/.test(n.expression.expression.getText(sf))) {
          findings.push({ rule: "auth/native-sign-out", file, line: ctx.lineOf(file, n.getStart(sf)), message: `raw ${n.getText(sf).slice(0, 60)}`, fix: "Call bridges.signOutEverywhere(supabase) (@allshift/platform/bridges): tells the app first, then signs out with local scope." });
        }
        import_typescript2.default.forEachChild(n, visit);
      };
      visit(sf);
    }
    return { findings };
  }
};
var CHECKOUT_RE = /checkout\.sessions\.create|billingPortal\.sessions\.create|subscriptions\.create|paymentIntents\.create|paymentLinks\.create/;
var checkoutShellRefusal = {
  id: "checkout/shell-refusal",
  title: "Stripe checkout routes refuse the store shell (and Apple-billed accounts)",
  profiles: ["store-shell"],
  severity: "error",
  why: "A purchase in the app goes through Apple, never a web checkout (3.1.1); an Apple-billed account must not be billed twice (FundShift fix/iap).",
  run(ctx) {
    const findings = [];
    for (const r of ctx.routes()) {
      const src = ctx.read(r.file);
      if (!CHECKOUT_RE.test(src) || /webhook|\/cron(?:\/|$)/i.test(r.path)) continue;
      if (!/mode:\s*["'`]subscription["'`]|billingPortal|subscriptions\.create|subscription_data|PRICE_ID|priceId|price_id|plan/.test(src)) continue;
      if (!/isShellRequest|isStoreShell|shellCheckoutRefusal|x-shift-shell/.test(src)) findings.push({ rule: "checkout/shell-refusal", file: r.file, message: "starts a Stripe session without refusing the store shell", fix: "Return shellCheckoutRefusal(shell, req) (403) first." });
    }
    return { findings };
  }
};
var checkoutDemoGuard = {
  id: "checkout/demo-guard",
  title: "Stripe routes refuse demo accounts",
  profiles: ["web"],
  severity: "error",
  why: "A persona playthrough opened a LIVE Checkout from a throwaway demo user and created a real Stripe customer (RealShift 67a83a1).",
  run(ctx) {
    const findings = [];
    for (const r of ctx.routes()) {
      const src = ctx.read(r.file);
      if (!CHECKOUT_RE.test(src) || /webhook/i.test(r.path)) continue;
      if (!/demoPaymentsBlocked|is_demo|isDemo|demoGuard/.test(src)) findings.push({ rule: "checkout/demo-guard", file: r.file, message: "starts a Stripe session without a demo-account check", fix: "Return demoPaymentsBlocked(db, user.id) (403) before any Stripe call." });
    }
    return { findings };
  }
};
var reportBlock = {
  id: "moderation/report-block",
  title: "User-to-user messaging has report and block",
  profiles: ["store-shell"],
  severity: "error",
  why: "App Store 1.2: any place one person's words reach another needs report + block, reviewed within 24 hours.",
  run(ctx) {
    if (ctx.opts.messaging === void 0) return { findings: [], skipped: "set `messaging: true|false` (does the product have user-to-user messaging?)" };
    if (!ctx.opts.messaging) return { findings: [], skipped: "no user-to-user messaging (say so in the App Review notes)" };
    const paths = ctx.routes().map((r) => r.path);
    const findings = [];
    if (!paths.some((p) => /report/.test(p))) findings.push({ rule: "moderation/report-block", file: ctx.appDirs()[0] ?? ".", message: "no report route", fix: "Add a report route (cleanReportReason / reportEmail from @allshift/platform/moderation)." });
    if (!paths.some((p) => /block/.test(p))) findings.push({ rule: "moderation/report-block", file: ctx.appDirs()[0] ?? ".", message: "no block route", fix: "Add a block route (threadState / visibleMessages from @allshift/platform/moderation)." });
    return { findings };
  }
};

// src/rules/web.ts
var import_typescript3 = __toESM(require("typescript"), 1);
function usesPlatform(ctx, re) {
  return [...ctx.sourceFiles(), ...ctx.routes().map((r) => r.file)].some((f) => {
    const src = ctx.read(f);
    return /@allshift\/platform/.test(src) && re.test(src);
  });
}
var FIXED_OVERLAY = /(?:^|\s)fixed(?:\s|$)/;
var COVERS = /(?:^|\s)(?:inset-0|inset-x-0|inset-y-0|bottom-0|top-0)(?:\s|$)/;
var fixedOverlayPortals = {
  id: "ui/fixed-overlay-portals",
  title: "Every fixed overlay portals to <body>",
  profiles: ["web"],
  severity: "error",
  why: "A transformed / filtered / backdrop-filter ancestor (CanvasTransition, glass panels) becomes the containing block for `position: fixed`; RealShift's drawer rendered 7,000px off-screen and AgentShift's launcher was 59px tall in WebKit.",
  run(ctx) {
    const findings = [];
    for (const file of ctx.sourceFiles().filter((f) => /\.tsx$/.test(f))) {
      const src = ctx.read(file);
      if (!/\bfixed\b/.test(src)) continue;
      if (/createPortal\s*\(|<Portal\b|<\w*Portal\b|<Dialog(?:\.Portal)?\b|<Drawer\.Portal\b|ReactDOM\.createPortal/.test(src)) continue;
      const sf = ctx.sf(file);
      let count = 0;
      let first = 0;
      const visit = (n) => {
        if (import_typescript3.default.isJsxAttribute(n) && n.name.getText(sf) === "className" && n.initializer) {
          const text = n.initializer.getText(sf);
          if (FIXED_OVERLAY.test(text.replace(/["'`{}()]/g, " ")) && COVERS.test(text.replace(/["'`{}()]/g, " "))) {
            count++;
            first ||= ctx.lineOf(file, n.getStart(sf));
          }
        }
        if (import_typescript3.default.isPropertyAssignment(n) && n.name.getText(sf) === "position" && /["']fixed["']/.test(n.initializer.getText(sf))) {
          const obj = n.parent.getText(sf);
          if (/inset|top:\s*0|bottom:\s*0/.test(obj)) {
            count++;
            first ||= ctx.lineOf(file, n.getStart(sf));
          }
        }
        import_typescript3.default.forEachChild(n, visit);
      };
      visit(sf);
      if (count) findings.push({ rule: "ui/fixed-overlay-portals", file, line: first, message: `${count} fixed overlay${count > 1 ? "s" : ""} rendered in place (no createPortal in the file)`, fix: "Render the overlay with createPortal(\u2026, document.body) after mount, or allowlist it with the reason it can never sit under a transformed ancestor." });
    }
    return { findings };
  }
};
var demoThrowaway = {
  id: "canvas/demo-throwaway",
  title: "A shared demo canvas never persists or restores",
  profiles: ["web"],
  severity: "error",
  why: "One shared demo account restored a desktop visitor's layout on an iPad and left 40% of the board empty (AgentShift M6); RealShift's rule: persist={!throwaway}.",
  run(ctx) {
    const findings = [];
    let mounts = 0;
    for (const file of ctx.sourceFiles().filter((f) => /\.[jt]sx$/.test(f))) {
      const src = ctx.read(file);
      if (!/<Canvas(?:Provider|Host)\b|<LivingCanvas\b/.test(src)) continue;
      const sf = ctx.sf(file);
      const visit = (n) => {
        if ((import_typescript3.default.isJsxOpeningElement(n) || import_typescript3.default.isJsxSelfClosingElement(n)) && /^(?:CanvasProvider|CanvasHost|LivingCanvas)$/.test(n.tagName.getText(sf))) {
          mounts++;
          const persist = n.attributes.properties.find((p) => import_typescript3.default.isJsxAttribute(p) && p.name.getText(sf) === "persist");
          if (persist) {
            const init = persist.initializer;
            const literalTrue = !init || import_typescript3.default.isJsxExpression(init) && init.expression?.kind === import_typescript3.default.SyntaxKind.TrueKeyword;
            if (literalTrue) findings.push({ rule: "canvas/demo-throwaway", file, line: ctx.lineOf(file, n.getStart(sf)), message: `<${n.tagName.getText(sf)} persist> is always on, demo included`, fix: "Pass persist={!throwaway} and savedSession only when not throwaway (isThrowawayDemo + canvasPersistence from @allshift/platform/demo)." });
          }
        }
        import_typescript3.default.forEachChild(n, visit);
      };
      visit(sf);
    }
    return mounts ? { findings } : { findings, skipped: "no living-canvas mount" };
  }
};
function functionBodies(ctx, file, name) {
  const sf = ctx.sf(file);
  const out = [];
  const visit = (n) => {
    if (import_typescript3.default.isFunctionDeclaration(n) && n.name?.text === name && n.body) out.push({ text: n.body.getText(sf), line: ctx.lineOf(file, n.getStart(sf)) });
    if (import_typescript3.default.isVariableDeclaration(n) && import_typescript3.default.isIdentifier(n.name) && n.name.text === name && n.initializer) out.push({ text: n.initializer.getText(sf), line: ctx.lineOf(file, n.getStart(sf)) });
    if (import_typescript3.default.isPropertyAssignment(n) && n.name.getText(sf) === name) out.push({ text: n.initializer.getText(sf), line: ctx.lineOf(file, n.getStart(sf)) });
    if (import_typescript3.default.isMethodDeclaration(n) && n.name.getText(sf) === name && n.body) out.push({ text: n.body.getText(sf), line: ctx.lineOf(file, n.getStart(sf)) });
    import_typescript3.default.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}
var botShellExempt = {
  id: "bot/shell-exempt-first",
  title: "The bot filter exempts the store shell FIRST",
  profiles: ["web"],
  severity: "error",
  why: "WKWebView reports a zero-size outer window: RealShift's bot filter silently dropped 100% of iOS-app error reports from 11/14 to 11/28.",
  run(ctx) {
    const findings = [];
    let defs = 0;
    for (const file of ctx.sourceFiles()) {
      const src = ctx.read(file);
      if (!/isLikelyBot/.test(src) || !/outerWidth|webdriver|UA_BOT/.test(src)) continue;
      for (const body of functionBodies(ctx, file, "isLikelyBot")) {
        defs++;
        const code = body.text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
        const shellAt = code.search(/detectShellClient|isShellUA|isShell\w*\(|inNativeShell|isNativeShell|opts\.isShell/);
        const firstRule = code.search(/UA_BOT|webdriver|outerWidth|plugins|languages/);
        if (shellAt < 0) findings.push({ rule: "bot/shell-exempt-first", file, line: body.line, message: "isLikelyBot() never exempts the store shell", fix: "Use createBotSignals({ isShell }) from @allshift/platform/bot, or check the shell before any other rule." });
        else if (firstRule >= 0 && shellAt > firstRule) findings.push({ rule: "bot/shell-exempt-first", file, line: body.line, message: "isLikelyBot() checks crawler rules before the shell exemption", fix: "Move the shell check to the top of the chain (RealShift 5a33ba9), or use createBotSignals." });
      }
    }
    if (defs) return { findings };
    if (usesPlatform(ctx, /createBotSignals|createClientPlatform/)) return { findings, info: ["wired through @allshift/platform (createBotSignals: shell exempt first)"] };
    return { findings, skipped: "no bot filter at all (see errors/bot-filtered)" };
  }
};
var fetchBeforeBeacon = {
  id: "errors/fetch-before-beacon",
  title: "Telemetry uses fetch(keepalive) first; sendBeacon only as a fallback",
  profiles: ["web"],
  severity: "error",
  why: "navigator.sendBeacon is a silent black hole in WKWebView (Apple WebView law #3): zero iPad reports ever landed while beacons were first.",
  run(ctx) {
    const findings = [];
    for (const file of ctx.sourceFiles()) {
      if (!/sendBeacon/.test(ctx.read(file))) continue;
      const sf = ctx.sf(file);
      const visit = (n) => {
        if (import_typescript3.default.isPropertyAccessExpression(n) && n.name.text === "sendBeacon" && import_typescript3.default.isCallExpression(n.parent) && n.parent.expression === n) {
          let ok = false;
          for (let p = n.parent; p; p = p.parent) {
            if (import_typescript3.default.isCatchClause(p)) {
              ok = true;
              break;
            }
            if (import_typescript3.default.isCallExpression(p) && import_typescript3.default.isPropertyAccessExpression(p.expression) && p.expression.name.text === "catch" && p.arguments.some((a) => a.pos <= n.pos && n.end <= a.end)) {
              ok = true;
              break;
            }
            if ((import_typescript3.default.isFunctionDeclaration(p) || import_typescript3.default.isVariableDeclaration(p)) && p.name && /beacon|fallback/i.test(p.name.getText(sf))) {
              ok = true;
              break;
            }
          }
          if (!ok) findings.push({ rule: "errors/fetch-before-beacon", file, line: ctx.lineOf(file, n.getStart(sf)), message: "sendBeacon is called outside a fetch failure path", fix: "Send with fetch(url, { keepalive: true }) and call sendBeacon only in its .catch (createClientErrorReporter does this)." });
        }
        import_typescript3.default.forEachChild(n, visit);
      };
      visit(sf);
    }
    return { findings };
  }
};
var errorsBotFiltered = {
  id: "errors/bot-filtered",
  title: "The client error reporter drops crawler renders and unload aborts",
  profiles: ["web"],
  severity: "error",
  why: 'Deploy-triggered crawlers and "Failed to fetch" on navigation filled error_events with noise and paged Tyler (RealShift 2026-11-14).',
  run(ctx) {
    const findings = [];
    let reporters = 0;
    for (const file of ctx.sourceFiles()) {
      const src = ctx.read(file);
      if (!/export\s+(?:async\s+)?function\s+reportClientError|export\s+const\s+reportClientError\s*=/.test(src)) continue;
      reporters++;
      if (/createClientErrorReporter/.test(src) && /signals/.test(src)) continue;
      if (!/isLikelyBot/.test(src) || !/isUnloading/.test(src)) findings.push({ rule: "errors/bot-filtered", file, message: `reportClientError() does not check ${["isLikelyBot", "isUnloading"].filter((x) => !src.includes(x)).join(" / ")}`, fix: "Build it with createClientErrorReporter({ endpoint, signals: createBotSignals(...) }) from @allshift/platform/errors." });
    }
    if (reporters) return { findings };
    if (usesPlatform(ctx, /createClientErrorReporter|createClientPlatform/)) return { findings, info: ["wired through @allshift/platform (createClientErrorReporter with bot signals)"] };
    return { findings, skipped: "no client error reporter found" };
  }
};
var CRON_GUARD = /requireCron|verifyCron|isAuthorizedCron|cronGuard|withCron|requireCronAuth|authorizeCron|CRON_SECRET/;
function cronPaths(ctx) {
  const out = [];
  for (const f of ["vercel.json", "../vercel.json"]) {
    if (!ctx.exists(f)) continue;
    try {
      const j = JSON.parse(ctx.read(f));
      for (const c of j.crons ?? []) if (c.path) out.push(c.path.split("?")[0]);
    } catch {
    }
  }
  return out;
}
var cronGuarded = {
  id: "cron/guarded",
  title: "Every cron route checks the cron secret",
  profiles: ["web"],
  severity: "error",
  why: "An unguarded cron is a public trigger for bulk email, SMS and model spend.",
  run(ctx) {
    const scheduled = new Set(cronPaths(ctx));
    const routes = ctx.routes().filter((r) => /\/cron(?:\/|$)/.test(r.path) || scheduled.has(r.path));
    if (!routes.length) return { findings: [], skipped: "no cron routes" };
    const findings = routes.filter((r) => !CRON_GUARD.test(ctx.read(r.file))).map((r) => ({ rule: "cron/guarded", file: r.file, message: `${r.path} runs without a cron-secret check`, fix: "Start the handler with `const denied = requireCron(req); if (denied) return denied` (@allshift/platform/cron)." }));
    const missing = [...scheduled].filter((p) => !ctx.routes().some((r) => r.path === p));
    return { findings, info: missing.length ? [`vercel.json schedules paths with no route file: ${missing.join(", ")}`] : [] };
  }
};
var cronFailClosed = {
  id: "cron/fail-closed",
  title: "Cron auth fails closed and compares in constant time",
  profiles: ["web"],
  severity: "error",
  why: "A missing CRON_SECRET must never open the endpoint, and `!==` leaks the secret by timing (AgentShift/FundShift rule; RealShift's verifyCron was behind).",
  run(ctx) {
    const findings = [];
    let defs = 0;
    for (const file of ctx.sourceFiles()) {
      const src = ctx.read(file);
      if (!/export\s+(?:async\s+)?function\s+(?:verifyCron|requireCron|isAuthorizedCron|authorizeCron)|export\s+const\s+(?:verifyCron|requireCron)\s*=/.test(src)) continue;
      defs++;
      if (/[!=]==?\s*`Bearer \$\{|`Bearer \$\{[^`]+`\s*[!=]==?/.test(src)) findings.push({ rule: "cron/fail-closed", file, message: "compares the Bearer secret with ===/!== (timing leak)", fix: "Use isAuthorizedCron (constant-time) from @allshift/platform/cron." });
      if (/if\s*\(\s*secret\s*&&/.test(src) || /NODE_ENV\s*===?\s*["']production["']/.test(src)) findings.push({ rule: "cron/fail-closed", file, message: "lets requests through when CRON_SECRET is unset outside production", fix: "Refuse every request when the secret is unset, in every environment (requireCron)." });
    }
    if (defs) return { findings };
    if (usesPlatform(ctx, /@allshift\/platform\/cron|requireCron/)) return { findings, info: ["wired through @allshift/platform/cron (fail closed, constant time)"] };
    return { findings, skipped: "no local cron-auth module" };
  }
};
var SERVICE_CLIENT = /\b(?:adminClient|supabaseAdmin|serviceClient|svc|admin|createServiceClient\(\)|createAdminClient\(\)|getServiceClient\(\)|getAdminClient\(\)|serviceRoleClient)\b/;
var noBearerServiceRole = {
  id: "auth/no-bearer-service-role",
  title: "A Bearer token never yields a service-role client",
  profiles: ["web"],
  severity: "error",
  why: "Handing the RLS-off client to a Bearer caller made every mobile route an IDOR with any valid token (RealShift security audit 2026-11-26, a29c225).",
  run(ctx) {
    const findings = [];
    for (const file of ctx.sourceFiles()) {
      const src = ctx.read(file);
      if (!/Bearer|bearerToken|authorization/i.test(src)) continue;
      const sf = ctx.sf(file);
      const visit = (n) => {
        if (import_typescript3.default.isFunctionDeclaration(n) || import_typescript3.default.isArrowFunction(n) || import_typescript3.default.isFunctionExpression(n) || import_typescript3.default.isMethodDeclaration(n)) {
          const body = n.body?.getText(sf) ?? "";
          if (/["'`]Bearer |bearerToken\(|replace\(\/\^Bearer/i.test(body) && /getUser\s*\(/.test(body)) {
            const check = (r) => {
              if (import_typescript3.default.isReturnStatement(r) && r.expression && import_typescript3.default.isObjectLiteralExpression(r.expression)) {
                for (const p of r.expression.properties) {
                  const v = import_typescript3.default.isPropertyAssignment(p) ? p.initializer.getText(sf) : import_typescript3.default.isShorthandPropertyAssignment(p) ? p.name.getText(sf) : "";
                  const key = p.name?.getText(sf) ?? "";
                  if (/^(?:db|supabase|client|sb)$/.test(key) && SERVICE_CLIENT.test(v)) {
                    findings.push({ rule: "auth/no-bearer-service-role", file, line: ctx.lineOf(file, r.getStart(sf)), message: `the Bearer path returns ${key}: ${v.slice(0, 40)} (service role, RLS off)`, fix: "Return an anon-key client carrying the caller's JWT (resolveAuthedUser + userClientForToken, @allshift/platform/auth)." });
                  }
                }
              }
              if (r !== n && (import_typescript3.default.isFunctionDeclaration(r) || import_typescript3.default.isArrowFunction(r) || import_typescript3.default.isFunctionExpression(r))) return;
              import_typescript3.default.forEachChild(r, check);
            };
            import_typescript3.default.forEachChild(n, check);
          }
        }
        if (import_typescript3.default.isCallExpression(n) && /createClient$/.test(n.expression.getText(sf))) {
          const t = n.getText(sf);
          if (/SERVICE_ROLE/.test(t) && /Authorization\s*:\s*`Bearer \$\{/.test(t)) findings.push({ rule: "auth/no-bearer-service-role", file, line: ctx.lineOf(file, n.getStart(sf)), message: "a service-role client is built carrying a user's Bearer token", fix: "Build user clients with the ANON key; the service role never carries a caller's token." });
        }
        import_typescript3.default.forEachChild(n, visit);
      };
      visit(sf);
    }
    return { findings };
  }
};
var COST_RE = /new Anthropic|anthropic\.messages|\.messages\.(?:create|stream)\(|callShift\(|runConcierge\(|streamText\(|generateText\(|generateObject\(|new OpenAI|openai\.|sendEmail\(|send[A-Z]\w*Email\(|resend\.emails|synthesizeSpeech|textToSpeech|\btts\(|transcribe\(|elevenlabs|api\.elevenlabs|sendSms\(|sendLineSms|placeCall|sendFax|generateLink\(|rentcast|attom|batchdata|tavily|heygen|voyage/i;
var GUARD_RE = /checkRateLimit|rateLimit|ratelimit|RateLimit|checkNamed|CRON_SECRET|new Map<string,\s*\{\s*(?:n|count|hits)\s*:|new Map<string,\s*number\[\]>|checkAnonRateLimit|checkIdentifierRateLimit|checkAiDailyBudget|aiBudget|requireCron|verifyCron|isAuthorizedCron|readTwilioWebhook|validateRequest|verify[A-Za-z]*Signature|constructEvent|verifyWebhook|verifyPartner|[Tt]wilioSignature|x-twilio-signature|requireAdmin|isAdmin\(|requireFounder|isFounder\(|isFounderEmail|ownerContext|withPartyLink|withRateLimit|limiter\./;
var spendRoutesLimited = {
  id: "ratelimit/spend-routes",
  title: "Every route that spends money is rate limited (or signed-caller only)",
  profiles: ["web", "ai-routes"],
  severity: "error",
  why: "One looping client can burn the shared model / SMS / TTS budget; the limiter is the floor (AgentShift rate-limit coverage, FundShift spend caps).",
  run(ctx) {
    const findings = [];
    for (const r of ctx.routes()) {
      const src = ctx.read(r.file);
      if (!COST_RE.test(src) || GUARD_RE.test(src)) continue;
      const viaHelper = ctx.withImports(r.file, 1).slice(1).some((f) => GUARD_RE.test(ctx.read(f)) && /export/.test(ctx.read(f)) && /checkRateLimit|rateLimit/.test(ctx.read(f)) && /with|guard|limit/i.test(f));
      if (viaHelper) continue;
      findings.push({ rule: "ratelimit/spend-routes", file: r.file, message: `${r.path} spends (${(src.match(COST_RE) ?? [""])[0]}) without a rate limit`, fix: "Check createRateLimiter(...).check(getRateLimitKey(req, user.id), budget) and return rateLimitResponse(resetAt) when not allowed." });
    }
    return { findings };
  }
};
var noPrivateLimiter = {
  id: "ratelimit/no-private-limiter",
  title: "No route keeps a private per-instance limiter",
  profiles: ["web"],
  severity: "warn",
  why: "A route-local Map is per-instance only; a burst over a few warm lambdas gets a few times the budget. One seam meters across instances (Upstash).",
  run(ctx) {
    const findings = ctx.routes().filter((r) => /new Map<string,\s*\{\s*(?:n|count|hits)\s*:|new Map<string,\s*number\[\]>/.test(ctx.read(r.file))).map((r) => ({ rule: "ratelimit/no-private-limiter", file: r.file, message: "keeps its own in-memory limiter", fix: "Use the product's createRateLimiter seam (@allshift/platform/rate-limit)." }));
    return { findings };
  }
};
var MODEL_CALL = /new Anthropic|anthropic\.messages|\.messages\.(?:create|stream)\(|callShift\(|runConcierge\(|streamText\(|generateText\(|from ["']@anthropic-ai\/sdk["']/;
var aiShellAppRule = {
  id: "ai/shell-app-rule",
  title: "Every user-facing AI route pushes the shell APP RULE",
  profiles: ["ai-routes", "store-shell"],
  requireAllProfiles: true,
  severity: "error",
  why: "The companion had no copy of the rule and sold plans inside the app (RealShift 3fbf9d0); the model must hear the 3.1.1 rule on every shell request.",
  run(ctx) {
    const findings = [];
    for (const r of ctx.routes()) {
      if (/\/(?:cron|webhooks?|admin|internal)(?:\/|$)/.test(r.path)) continue;
      const files = ctx.withImports(r.file, 1);
      const src = ctx.read(r.file);
      if (!MODEL_CALL.test(src) && !files.slice(1).some((f) => MODEL_CALL.test(ctx.read(f)) && /\/(?:shift|brain|ai|chat|companion|concierge)/i.test(f))) continue;
      if (files.some((f) => /SHELL_APP_RULE|appRule|shellAppRule|APP RULE/.test(ctx.read(f)))) continue;
      findings.push({ rule: "ai/shell-app-rule", file: r.file, message: `${r.path} calls a model without the shell APP RULE`, fix: "When shell.isShellRequest(req), append shell.appRule as the LAST system block (createShell(config).appRule)." });
    }
    return { findings };
  }
};
var PROVIDER_RE = /from\s+["'](?:resend|twilio|@sendgrid\/mail|postmark|nodemailer|telnyx)["']|require\(["'](?:resend|twilio)["']\)|api\.resend\.com|api\.twilio\.com|api\.telnyx\.com|new Resend\(/;
var singleSendGate = {
  id: "comms/single-send-gate",
  title: "Email / SMS providers are called from the send gate only",
  profiles: ["web"],
  severity: "warn",
  why: "Consent, opt-out, quiet hours, demo/review-account suppression and sender identity live in ONE gate; a direct provider call skips them (FundShift fix wave; AgentShift never-mail-the-review-account).",
  run(ctx) {
    const files = [...ctx.sourceFiles(), ...ctx.walk("app/api"), ...ctx.walk("src/app/api")].filter((f, i, a) => a.indexOf(f) === i && PROVIDER_RE.test(ctx.read(f)));
    const gates = ctx.paths.sendGates ?? files.filter((f) => /(?:^|\/)lib\/(?:[^/]+\/)?(?:email|mail|sms|comms|notify|send|twilio|resend|messaging)[^/]*\.[jt]s$/.test(f));
    const findings = files.filter((f) => !gates.includes(f)).map((f) => ({ rule: "comms/single-send-gate", file: f, message: "calls an email/SMS provider directly", fix: `Send through the gate (${gates.join(", ") || "declare paths.sendGates"}) so consent and suppression apply.` }));
    return { findings, info: [`send gates: ${gates.join(", ") || "none"}`] };
  }
};
var PLATFORM_SYMBOLS = [
  [/^(?:isShellUA|isShellRequest|detectShellClient|isNativeShellUA|SHELL_STAMP_SCRIPT|SHELL_APP_RULE|isStoreShell|useShell|inNativeShell)$/, "shell / next / react"],
  [/^(?:verifyAppleJws|applyAppleTransaction|decideApply|decideApplePlan|planNotification|purchaseBlock)$/, "iap"],
  [/^(?:isLikelyBot|isUnloading|isBotUserAgent|isClientHangup)$/, "bot"],
  [/^reportClientError$/, "errors"],
  [/^(?:checkRateLimit|getRateLimitKey|rateLimitResponse|createRateLimiter)$/, "rate-limit"],
  [/^(?:requireCron|verifyCron|isAuthorizedCron|runCron|cronQueryFailed)$/, "cron"],
  [/^(?:ownsStoragePath|assertOwnedPath)$/, "storage"],
  [/^(?:signOutEverywhere|notifyShellSignOut|openNativeSubscribe|nativeIapAvailable|useNativeIap|canNativeSubscribe)$/, "bridges / react"],
  [/^(?:createNativeSpeechRecognition|nativeSpeechAvailable|requestNativeSpeechPermission|shouldTranscribe|cleanTranscript)$/, "speech"],
  [/^(?:cleanReportReason|threadState|visibleMessages|moderationRecipients)$/, "moderation"],
  [/^(?:demoPaymentsBlocked|canvasSessionFor)$/, "demo"],
  [/^(?:shellCheckoutRefusal|appleBilledRefusal)$/, "checkout"],
  [/^(?:accessMessage|trialNotification)$/, "shell-copy"],
  [/^(?:getAuthedUser|seatActivation|sessionProvesEmail|authMethodsOf)$/, "auth"]
];
var localCopies = {
  id: "platform/local-copies",
  title: "Platform modules are imported from @allshift/platform, not copied",
  profiles: ["web"],
  severity: "warn",
  why: "Copy-paste is how the family drifted (botSignals, rate limits, cron auth, IAP). After a product migrates, raise this rule to error.",
  run(ctx) {
    const findings = [];
    for (const file of ctx.sourceFiles()) {
      const src = ctx.read(file);
      if (/@allshift\/platform/.test(src) && !/export\s+(?:async\s+)?function/.test(src)) continue;
      const sf = ctx.sf(file);
      const names = [];
      for (const st of sf.statements) {
        const exported = import_typescript3.default.canHaveModifiers(st) && import_typescript3.default.getModifiers(st)?.some((m) => m.kind === import_typescript3.default.SyntaxKind.ExportKeyword);
        if (!exported) continue;
        if (import_typescript3.default.isFunctionDeclaration(st) && st.name) names.push(st.name.text);
        if (import_typescript3.default.isVariableStatement(st)) {
          for (const d of st.declarationList.declarations) if (import_typescript3.default.isIdentifier(d.name) && d.initializer && !/^create(?:Shell|Bridges|BotSignals|ClientErrorReporter|NativeSpeech|RateLimiter)\(|^definePlatform\(|shell\.|bridges\.|platform\./.test(d.initializer.getText(sf))) names.push(d.name.text);
        }
      }
      const hits = /* @__PURE__ */ new Map();
      for (const n of names) for (const [re, mod] of PLATFORM_SYMBOLS) if (re.test(n)) hits.set(mod, [...hits.get(mod) ?? [], n]);
      for (const [mod, ns] of hits) findings.push({ rule: "platform/local-copies", file, message: `local copy of ${ns.join(", ")}`, fix: `Delete it and import from @allshift/platform/${mod.split(" ")[0]} (docs/PLATFORM.md migration guide).` });
    }
    return { findings };
  }
};

// src/rules/native.ts
function mobileJson(ctx, file) {
  if (!ctx.exists(`<mobile>/${file}`)) return null;
  try {
    return JSON.parse(ctx.read(`<mobile>/${file}`));
  } catch {
    return null;
  }
}
function mobileDeps(ctx) {
  const pkg = mobileJson(ctx, "package.json");
  return new Set(Object.keys({ ...pkg?.dependencies ?? {}, ...pkg?.devDependencies ?? {} }));
}
function appConfigText(ctx) {
  for (const f of ["app.json", "app.config.ts", "app.config.js", "app.config.json"]) {
    if (ctx.exists(`<mobile>/${f}`)) return { file: `<mobile>/${f}`, text: ["app.json", "app.config.ts", "app.config.js", "app.config.json"].map((x) => ctx.read(`<mobile>/${x}`)).join("\n") };
  }
  return null;
}
var PURPOSE = {
  camera: ["NSCameraUsageDescription", ["cameraPermission"]],
  photos: ["NSPhotoLibraryUsageDescription", ["photosPermission"]],
  microphone: ["NSMicrophoneUsageDescription", ["microphonePermission", "recordAudioAndroid"]],
  speech: ["NSSpeechRecognitionUsageDescription", ["speechRecognitionPermission"]],
  location: ["NSLocationWhenInUseUsageDescription", ["locationWhenInUsePermission", "locationAlwaysAndWhenInUsePermission"]],
  contacts: ["NSContactsUsageDescription", ["contactsPermission"]],
  calendar: ["NSCalendarsUsageDescription", ["calendarPermission"]],
  faceid: ["NSFaceIDUsageDescription", ["faceIDPermission"]]
};
var NEEDS = [
  ["react-native-webview", ["camera", "photos", "microphone"], "the WebView can open the file picker, the camera and getUserMedia"],
  ["expo-speech-recognition", ["speech", "microphone"], "on-device speech recognition"],
  ["expo-image-picker", ["photos", "camera"], "the image picker"],
  ["expo-camera", ["camera"], "the camera"],
  ["expo-av", ["microphone"], "audio recording"],
  ["expo-audio", ["microphone"], "audio recording"],
  ["expo-location", ["location"], "location"],
  ["expo-contacts", ["contacts"], "contacts"],
  ["expo-calendar", ["calendar"], "calendars"],
  ["expo-local-authentication", ["faceid"], "Face ID"]
];
var plistPurposeStrings = {
  id: "native/plist-purpose-strings",
  title: "Info.plist purpose strings exist for every capability the app (and its WebView) can reach",
  profiles: ["native-app"],
  severity: "error",
  why: "App Store Connect rejects the upload without them (eas submit hides the error), and a WebView file input reaches the camera and photo library.",
  run(ctx) {
    if (!ctx.mobileRoot) return { findings: [], skipped: "no mobileRoot" };
    const cfg = appConfigText(ctx);
    if (!cfg) return { findings: [{ rule: "native/plist-purpose-strings", file: "<mobile>/app.json", message: "no app.json / app.config", fix: "Point mobileRoot at the Expo app." }] };
    const deps = mobileDeps(ctx);
    const findings = [];
    const reported = /* @__PURE__ */ new Set();
    for (const [dep, caps, what] of NEEDS) {
      if (!deps.has(dep)) continue;
      for (const cap of caps) {
        const [key, props] = PURPOSE[cap];
        if (reported.has(key)) continue;
        const present = new RegExp(`["']?${key}["']?\\s*:\\s*["'\`][^"'\`]{8,}`).test(cfg.text) || props.some((p) => new RegExp(`["']?${p}["']?\\s*:\\s*["'\`][^"'\`]{8,}`).test(cfg.text));
        if (!present) {
          reported.add(key);
          findings.push({ rule: "native/plist-purpose-strings", file: cfg.file, message: `${dep} (${what}) needs ${key}`, fix: `Add ios.infoPlist.${key} (a sentence saying why) or the plugin's ${props[0]} prop.` });
        }
      }
    }
    return { findings };
  }
};
var iapProductsMatch = {
  id: "iap/products-match",
  title: "IAP product ids match between the mobile app, the web code and the platform config",
  profiles: ["native-app", "store-shell"],
  severity: "error",
  why: "An id the server does not know is a 400 on a paid purchase; an id the app never offers is dead config (product ids can never be reused in ASC).",
  run(ctx) {
    const apple = ctx.config.apple;
    if (!apple) return { findings: [], skipped: "no apple config (no in-app purchase)" };
    const want = new Set(Object.keys(apple.products));
    const prefix = `${apple.bundleId}.`;
    const findIds = (files) => {
      const ids = /* @__PURE__ */ new Map();
      for (const f of files) for (const s of ctx.strings(f)) if (s.text.startsWith(prefix) && /^[a-z0-9._-]+$/i.test(s.text) && s.text.split(".").length > apple.bundleId.split(".").length + 1) ids.set(s.text, f);
      return ids;
    };
    const findings = [];
    const web = findIds(ctx.sourceFiles());
    for (const [id, f] of web) if (!want.has(id)) findings.push({ rule: "iap/products-match", file: f, message: `web code names ${id}, which the platform config does not sell`, fix: "Add it to definePlatform({ apple.products }) or remove it." });
    if (ctx.mobileRoot) {
      const deps = mobileDeps(ctx);
      const mobile = findIds(ctx.mobileFiles());
      const hasIap = ["expo-iap", "react-native-iap", "expo-in-app-purchases", "react-native-purchases"].some((d) => deps.has(d));
      if (!mobile.size && !hasIap) return { findings, info: ["the mobile binary carries no in-app purchase library"] };
      for (const [id, f] of mobile) if (!want.has(id)) findings.push({ rule: "iap/products-match", file: f, message: `the app offers ${id}, which the server does not know (a paid purchase would 400)`, fix: "Add it to the platform config, or stop offering it." });
      for (const id of want) if (!mobile.has(id)) findings.push({ rule: "iap/products-match", file: "<platformConfig>", message: `${id} is configured but the app never offers it`, fix: "Offer it in the app's product list, or drop it from the config." });
    }
    return { findings };
  }
};
var shellContract = {
  id: "native/shell-contract",
  title: "The app sends the configured UA token and the x-shift-shell header",
  profiles: ["native-app", "store-shell"],
  requireAllProfiles: true,
  severity: "error",
  why: "The web only knows it is in the shell through these tells; a renamed token turns the commerce-free render off.",
  run(ctx) {
    if (!ctx.mobileRoot) return { findings: [], skipped: "no mobileRoot" };
    const files = ctx.mobileFiles();
    const all = files.map((f) => ctx.read(f)).join("\n");
    const findings = [];
    if (!/react-native-webview/.test(all)) return { findings, skipped: "the app has no WebView shell" };
    if (!all.includes(ctx.config.shell.uaToken)) findings.push({ rule: "native/shell-contract", file: "<mobile>", message: `no applicationNameForUserAgent carrying ${ctx.config.shell.uaToken}`, fix: `Set applicationNameForUserAgent={\`${ctx.config.shell.uaToken}/\${version}\`} on the canvas WebView.` });
    if (!all.includes(ctx.config.shell.header)) findings.push({ rule: "native/shell-contract", file: "<mobile>", message: `API calls never send ${ctx.config.shell.header}`, fix: `Send ${ctx.config.shell.header}: ios|android on every API request.` });
    return { findings };
  }
};

// src/rules/db.ts
var import_privacy = require("@allshift/platform/privacy");
var IDENT = `(?:"[^"]+"|[A-Za-z_][\\w$]*)`;
var QNAME = `(?:${IDENT}\\.)?${IDENT}`;
var unq = (s) => s.replace(/"/g, "").toLowerCase();
var split = (q) => {
  const parts = unq(q).split(".");
  return parts.length === 2 ? { schema: parts[0], name: parts[1] } : { schema: "public", name: parts[0] };
};
function stripComments(sql) {
  return sql.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ");
}
function replayMigrations(ctx) {
  const tables = /* @__PURE__ */ new Map();
  const createRe = new RegExp(`create\\s+(?:unlogged\\s+)?table\\s+(?:if\\s+not\\s+exists\\s+)?(${QNAME})\\s*\\(`, "gi");
  const dropRe = new RegExp(`drop\\s+table\\s+(?:if\\s+exists\\s+)?(${QNAME}(?:\\s*,\\s*${QNAME})*)`, "gi");
  const rlsRe = new RegExp(`alter\\s+table\\s+(?:if\\s+exists\\s+)?(?:only\\s+)?(${QNAME})\\s+enable\\s+row\\s+level\\s+security`, "gi");
  const renameRe = new RegExp(`alter\\s+table\\s+(?:if\\s+exists\\s+)?(${QNAME})\\s+rename\\s+to\\s+(${IDENT})`, "gi");
  const addColRe = new RegExp(`alter\\s+table\\s+(?:if\\s+exists\\s+)?(?:only\\s+)?(${QNAME})\\s+add\\s+column\\s+(?:if\\s+not\\s+exists\\s+)?(agent_id|owner_id|user_id)\\s+uuid`, "gi");
  for (const file of ctx.migrationFiles()) {
    const sql = stripComments(ctx.read(file));
    const events = [];
    for (const m of sql.matchAll(createRe)) {
      const { schema, name } = split(m[1]);
      if (schema !== "public") continue;
      let depth = 0;
      let i = (m.index ?? 0) + m[0].length - 1;
      const start = i;
      for (; i < sql.length; i++) {
        if (sql[i] === "(") depth++;
        else if (sql[i] === ")" && --depth === 0) break;
      }
      const body = sql.slice(start, i);
      const owners = new Set([...body.matchAll(/\b(agent_id|owner_id|user_id)\s+uuid\b/gi)].map((x) => x[1].toLowerCase()));
      events.push({ at: m.index ?? 0, run: () => {
        if (!tables.has(name)) tables.set(name, { file, ownerCols: owners, rls: false });
      } });
    }
    for (const m of sql.matchAll(dropRe)) for (const q of m[1].split(",")) events.push({ at: m.index ?? 0, run: () => tables.delete(split(q.trim()).name) });
    for (const m of sql.matchAll(rlsRe)) events.push({ at: m.index ?? 0, run: () => {
      const t = tables.get(split(m[1]).name);
      if (t) t.rls = true;
    } });
    for (const m of sql.matchAll(renameRe)) events.push({ at: m.index ?? 0, run: () => {
      const from = split(m[1]).name;
      const t = tables.get(from);
      if (t) {
        tables.delete(from);
        tables.set(unq(m[2]), t);
      }
    } });
    for (const m of sql.matchAll(addColRe)) events.push({ at: m.index ?? 0, run: () => tables.get(split(m[1]).name)?.ownerCols.add(m[2].toLowerCase()) });
    events.sort((a, b) => a.at - b.at).forEach((e) => e.run());
  }
  return tables;
}
var rlsEnabled = {
  id: "db/rls-enabled",
  title: "Every public table enables row level security",
  profiles: ["web"],
  severity: "error",
  why: "PostgREST exposes every public table to the anon key; a table without RLS is readable by anyone with the public key (FundShift check-rls lint).",
  run(ctx) {
    const files = ctx.migrationFiles();
    if (!files.length) return { findings: [], skipped: "no supabase/migrations" };
    const tables = replayMigrations(ctx);
    const findings = [...tables].filter(([, t]) => !t.rls).map(([name, t]) => ({ rule: "db/rls-enabled", file: t.file, message: `public.${name} never enables row level security`, fix: `Add \`alter table public.${name} enable row level security;\` (plus policies) in a new migration.` }));
    return { findings, info: [`${tables.size} public tables across ${files.length} migrations`] };
  }
};
var deleteCascade = {
  id: "account/delete-cascade",
  title: "Foreign keys to the account cascade or set null",
  profiles: ["web"],
  severity: "warn",
  why: "A NO ACTION / RESTRICT key to auth.users makes account deletion fail half-way (App Store 5.1.1(v); AgentShift check-data-coverage).",
  run(ctx) {
    const files = ctx.migrationFiles();
    if (!files.length) return { findings: [], skipped: "no supabase/migrations" };
    const findings = [];
    const re = /references\s+auth\.users\s*(?:\(\s*id\s*\))?([^,;)]*)/gi;
    for (const file of files) {
      const sql = stripComments(ctx.read(file));
      for (const m of sql.matchAll(re)) {
        if (/on\s+delete\s+(?:cascade|set\s+null|set\s+default)/i.test(m[1])) continue;
        const line = sql.slice(0, m.index ?? 0).split("\n").length;
        findings.push({ rule: "account/delete-cascade", file, line, message: `references auth.users without ON DELETE CASCADE / SET NULL`, fix: "Add ON DELETE CASCADE (owned rows) or SET NULL (audit rows) in a new migration." });
      }
    }
    return { findings, info: ["static view of the migrations; a later ALTER may already fix a key \u2014 confirm with the live-schema check (checkDataCoverage)"] };
  }
};
var exportCoverage = {
  id: "privacy/export-coverage",
  title: "Export my data covers every owned table (or says why not)",
  profiles: ["web"],
  severity: "error",
  why: "A right-of-access export that silently omits most of a person's data is not one (AgentShift 8663596).",
  run(ctx) {
    if (!ctx.opts.privacy) return { findings: [], skipped: "pass `privacy: { exportTables, excluded }` (the product's export map) to check it against the migrations" };
    if (!ctx.migrationFiles().length) return { findings: [], skipped: "no supabase/migrations" };
    const owned = {};
    for (const [name, t] of replayMigrations(ctx)) if (t.ownerCols.size) owned[name] = [...t.ownerCols];
    const problems = (0, import_privacy.checkDataCoverage)({ ownedTables: owned, exportTables: ctx.opts.privacy.exportTables, excluded: ctx.opts.privacy.excluded });
    return { findings: problems.map((p) => ({ rule: "privacy/export-coverage", file: "<privacy>", message: p, fix: "Export the table or exclude it with a reason in the product's data-export map." })) };
  }
};

// src/rules/index.ts
var RULES = [
  // brand (always)
  configValid,
  noWill,
  supportEmail,
  // store shell / App Review
  stampScript,
  noIpadUa,
  commerceFree,
  legalReachable,
  deletionRoute,
  wallExemptsAccount,
  nativeSignOut,
  checkoutShellRefusal,
  reportBlock,
  // web platform
  checkoutDemoGuard,
  fixedOverlayPortals,
  demoThrowaway,
  botShellExempt,
  errorsBotFiltered,
  fetchBeforeBeacon,
  cronGuarded,
  cronFailClosed,
  noBearerServiceRole,
  spendRoutesLimited,
  noPrivateLimiter,
  aiShellAppRule,
  singleSendGate,
  rlsEnabled,
  deleteCascade,
  exportCoverage,
  localCopies,
  // native app
  plistPurposeStrings,
  iapProductsMatch,
  shellContract
];

// src/check.ts
var MIN_REASON = 15;
function defaultProfiles(opts) {
  return ["brand", "web", "store-shell", "ai-routes", ...opts.mobileRoot ? ["native-app"] : []];
}
function resolveConfig(c) {
  if (c.__platform) return c;
  if ((0, import_config2.validatePlatformConfig)(c).length) {
    const raw = c;
    return (0, import_config2.definePlatform)({
      product: { name: raw.product?.name || "Product", slug: /^[a-z][a-z0-9-]*$/.test(raw.product?.slug ?? "") ? raw.product.slug : "product" },
      shell: { uaToken: /^[A-Za-z][A-Za-z0-9]*App$/.test(raw.shell?.uaToken ?? "") ? raw.shell.uaToken : "ProductApp", cookie: /^[a-z][a-z0-9_]*$/.test(raw.shell?.cookie ?? "") ? raw.shell.cookie : "x_shell", bridgePrefix: /^[a-z]{2,4}$/.test(raw.shell?.bridgePrefix ?? "") ? raw.shell.bridgePrefix : "xx" },
      hosts: { canonical: "example.com" },
      supportEmail: "support@allshiftai.com"
    });
  }
  return (0, import_config2.definePlatform)(c);
}
function ruleApplies(rule, profiles) {
  return rule.requireAllProfiles ? rule.profiles.every((p) => profiles.has(p)) : rule.profiles.some((p) => profiles.has(p));
}
function fileMatches(pattern, file) {
  if (pattern === file) return true;
  if (pattern.endsWith("/**")) return file.startsWith(pattern.slice(0, -2));
  return false;
}
function sameHits(a, b) {
  const ka = Object.keys(a ?? {}).sort();
  const kb = Object.keys(b).sort();
  return ka.length === kb.length && ka.every((k, i) => k === kb[i] && a[k] === b[k]);
}
function checkConformance(opts, rules = RULES) {
  const profiles = Array.from(/* @__PURE__ */ new Set(["brand", ...opts.profiles ?? defaultProfiles(opts)]));
  const config = resolveConfig(opts.platformConfig);
  const ctx = new Ctx(opts, config, profiles);
  const allow = opts.allow ?? [];
  const used = /* @__PURE__ */ new Set();
  const allowProblems = [];
  for (const a of allow) {
    if (!a.reason || a.reason.trim().length < MIN_REASON) allowProblems.push(`allow entry ${a.rule} \xB7 ${a.file} needs a written reason (\u2265 ${MIN_REASON} characters) \u2014 say why it can never reach a user`);
    if (!rules.some((r) => r.id === a.rule)) allowProblems.push(`allow entry names unknown rule ${a.rule}`);
  }
  const results = [];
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
    const findings = [];
    const allowed = [];
    for (const f of out.findings) {
      const entry = allow.find((a) => a.rule === rule.id && fileMatches(a.file, f.file) && (!a.match || f.message.includes(a.match)) && (!a.hits || !f.hits || sameHits(a.hits, f.hits)) && a.reason && a.reason.trim().length >= MIN_REASON);
      if (entry) {
        used.add(entry);
        allowed.push({ finding: f, reason: entry.reason });
      } else {
        const stale = allow.find((a) => a.rule === rule.id && fileMatches(a.file, f.file) && a.hits && f.hits && !sameHits(a.hits, f.hits));
        if (stale) {
          used.add(stale);
          findings.push({ ...f, message: `${f.message} \u2014 the reviewed hits were ${JSON.stringify(stale.hits)}; review the change and update the allow entry` });
        } else findings.push(f);
      }
    }
    const status = out.skipped && !out.findings.length ? "skip" : findings.length === 0 ? "pass" : severity === "error" ? "fail" : "warn";
    results.push({ ...base, status, findings, allowed, skipped: out.skipped, info: out.info });
  }
  for (const a of allow) {
    const ran = results.some((r) => r.rule === a.rule && r.status !== "off" && r.status !== "skip");
    if (ran && !used.has(a)) allowProblems.push(`stale allow entry: ${a.rule} \xB7 ${a.file} matches nothing any more \u2014 delete it`);
  }
  return {
    product: config.product.name,
    root: opts.root,
    profiles,
    results,
    allowProblems,
    failing: results.filter((r) => r.status === "fail").map((r) => r.rule)
  };
}
function formatReport(report, opts = {}) {
  const icon = { pass: "PASS", fail: "FAIL", warn: "WARN", skip: "SKIP", off: "OFF " };
  const lines = [`${report.product} \u2014 Shift family conformance (${report.profiles.join(", ")})`];
  for (const r of report.results) {
    lines.push(`  ${icon[r.status]}  ${r.rule}${r.findings.length ? ` (${r.findings.length})` : ""}${r.allowed.length ? ` [${r.allowed.length} allowed]` : ""}${r.skipped ? ` \u2014 ${r.skipped}` : ""}`);
  }
  for (const r of report.results) {
    if (!r.findings.length) continue;
    lines.push("", `${r.rule} \u2014 ${r.title}`, `  why: ${r.why}`);
    const shown = opts.verbose ? r.findings : r.findings.slice(0, 40);
    for (const f of shown) lines.push(`  \u2022 ${f.file}${f.line ? `:${f.line}` : ""} \u2014 ${f.message}`, `      fix: ${f.fix}`);
    if (shown.length < r.findings.length) lines.push(`  \u2026 ${r.findings.length - shown.length} more`);
  }
  if (report.allowProblems.length) lines.push("", "allowlist:", ...report.allowProblems.map((p) => `  \u2022 ${p}`));
  return lines.join("\n");
}
function formatFindings(r) {
  return [`${r.rule}: ${r.title}`, `why: ${r.why}`, ...r.findings.map((f) => `\u2022 ${f.file}${f.line ? `:${f.line}` : ""} \u2014 ${f.message}
    fix: ${f.fix}`)].join("\n");
}

// src/index.ts
function runFamilyConformance(opts) {
  const report = checkConformance(opts);
  (0, import_vitest.describe)(`Shift family conformance \u2014 ${report.product} (${report.profiles.join(", ")})`, () => {
    (0, import_vitest.it)("allowlist entries carry written reasons and are not stale", () => {
      (0, import_vitest.expect)(report.allowProblems, report.allowProblems.join("\n")).toEqual([]);
    });
    for (const r of report.results) {
      const title = `${r.rule} \u2014 ${r.title}`;
      if (r.status === "off") {
        import_vitest.it.skip(`${title} (turned off)`, () => {
        });
      } else if (r.status === "skip") {
        import_vitest.it.skip(`${title} (${r.skipped})`, () => {
        });
      } else if (r.status === "warn") {
        (0, import_vitest.it)(`${title} [warn: ${r.findings.length}]`, () => {
          console.warn(formatFindings(r));
        });
      } else {
        (0, import_vitest.it)(title, () => {
          if (r.findings.length) throw new Error(formatFindings(r));
        });
      }
    }
  });
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  MIN_REASON,
  RULES,
  checkConformance,
  defaultProfiles,
  formatFindings,
  formatReport,
  ruleApplies,
  runFamilyConformance
});
