import ts from "typescript";
import type { Ctx } from "../ctx";
import type { Finding, Rule } from "../types";

// ── shell/stamp-script ──────────────────────────────────────────────────────

export const stampScript: Rule = {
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
      findings: ok
        ? []
        : [{ rule: "shell/stamp-script", file: layouts[0], message: "the root layout does not inline the shell stamp script", fix: "Add <script dangerouslySetInnerHTML={{ __html: shell.stampScript }} /> to <head> (createShell(config) from @allshift/platform/shell)." }],
    };
  },
};

// ── shell/no-ipad-ua ────────────────────────────────────────────────────────

export const noIpadUa: Rule = {
  id: "shell/no-ipad-ua",
  title: "Shell detection never matches iPad / iPhone in the UA",
  profiles: ["store-shell"],
  severity: "error",
  why: "iPadOS WKWebView presents a Macintosh UA (Apple WebView law #1), and a real iPhone Safari is not the app.",
  run(ctx) {
    const findings: Finding[] = [];
    for (const file of ctx.sourceFiles()) {
      const src = ctx.read(file);
      if (!/iPad|iPhone/.test(src)) continue;
      const sf = ctx.sf(file);
      const visit = (node: ts.Node, scope: string | null) => {
        let name = scope;
        if ((ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node)) && node.name) name = node.name.getText(sf);
        else if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer && (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer))) name = node.name.text;
        if (ts.isRegularExpressionLiteral(node) && /iPad|iPhone/.test(node.text) && name && /shell|native|webview|inapp|isapp|wkweb|standalone/i.test(name)) {
          findings.push({ rule: "shell/no-ipad-ua", file, line: ctx.lineOf(file, node.getStart(sf)), message: `${name}() matches ${node.text}`, fix: "Use createShell(config).isShellUA / isAppleWebViewUA (AppleWebKit && !Safari/), never the device name." });
        }
        ts.forEachChild(node, (c) => visit(c, name));
      };
      visit(sf, null);
    }
    return { findings };
  },
};

// ── shell/commerce-free ─────────────────────────────────────────────────────

/** Words that sell, price, name a paid offer or point at a purchase (AgentShift shell-commerce-scan, generalised). */
export const COMMERCE_RE =
  /\b(upgrade|upgrading|subscribe|subscription|subscriptions|billing|billed|stripe|checkout|founding|free trial|day trial|start your trial|see plans|pick a plan|choose a plan|pricing|per month)\b|\/pricing\b|\/upgrade\b|\$\d[\d,]*(?:\.\d+)?\s*(?:\/\s*mo\b|\/\s*month|per month|a month)/gi;

/** A file that knows about the shell gates what it renders there. */
const SHELL_GUARD = /\buse(?:Native)?Shell\b|\bisStoreShell\b|\bisShellRequest\b|\bdetectShellClient\b|\buseNativeIap\b|\bnativeIapAvailable\b|\binNativeShell\b|\bisNativeShell\b|\bshell\s*[?&|]|!shell\b|\bclassName=["'{`][^"'}`]*\bcommerce\b|["']commerce["']|data-shell/;

const COPY_PROPS = /^(?:label|title|text|message|description|body|heading|subtitle|cta|placeholder|hint|tooltip|caption|summary|content|error|notice|line|say|speak|prompt)$/i;
const SKIP_ATTRS = /^attr:(?:className|class|key|id|data-[\w-]+|style|type|name|role|method|encType|rel|target|as|variant|size|src)$/;
const SKIP_CALLEES = /(?:^|\.)(?:fetch|select|eq|neq|in|from|rpc|order|is|ilike|like|match|filter|or|update|insert|upsert|headers?\.get|get|has|startsWith|endsWith|includes|test|replace|split|log|warn|error|info|debug|track|capture|require|import|env)$/;

export function commerceHits(ctx: Ctx, file: string): Record<string, number> {
  const hits: Record<string, number> = {};
  for (const s of ctx.strings(file)) {
    if (SKIP_ATTRS.test(s.kind)) continue;
    if (s.callee && SKIP_CALLEES.test(s.callee)) continue;
    if (s.kind === "string" && /^\/api\//.test(s.text)) continue;
    // Enum-ish values in code: a single lower-case word compared, switched on, or stored in a non-copy property.
    if (/^[a-z_-]+$/.test(s.text) && (s.context === "compare" || s.context === "case" || (s.context?.startsWith("prop:") && !COPY_PROPS.test(s.context.slice(5))))) continue;
    // Identifiers, column names, event names: no spaces and snake/camel/dotted shape.
    if (s.kind !== "jsx-text" && !/\s/.test(s.text) && /[_.:]|^[a-z]+[A-Z]/.test(s.text) && !/^\/(?:pricing|upgrade)\b/.test(s.text)) continue;
    for (const m of s.text.matchAll(COMMERCE_RE)) {
      const k = m[0].toLowerCase().replace(/\s+/g, " ");
      hits[k] = (hits[k] ?? 0) + 1;
    }
  }
  return hits;
}

function shellReachable(ctx: Ctx): string[] {
  const marketing = (ctx.paths.marketing ?? ["components/landing", "components/marketing", "app/(marketing)", "src/app/(marketing)", "src/components/landing", "src/components/marketing"]).map((d) => d.replace(/\/$/, "") + "/");
  const roots = ctx.paths.shellReachable ?? [...ctx.appDirs(), "components", "hooks", "src/components", "src/hooks"];
  return Array.from(new Set(roots.flatMap((r) => ctx.walk(r))))
    .filter((f) => /\.(?:tsx|ts|jsx)$/.test(f) && !/\/api\//.test(f) && !/\/route\.[jt]sx?$/.test(f))
    .filter((f) => !marketing.some((m) => f.startsWith(m)))
    .sort();
}

export const commerceFree: Rule = {
  id: "shell/commerce-free",
  title: "No commerce words reachable in the store shell",
  profiles: ["store-shell"],
  severity: "error",
  why: "App Store 3.1.1 rejected RealShift twice: inside the shell nothing may sell, price, name a plan or say where to buy. Client-side navigation never meets the proxy, so each component must be commerce-free itself.",
  run(ctx) {
    const findings: Finding[] = [];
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
      const summary = Object.entries(hits).map(([k, n]) => `${k}×${n}`).join(", ");
      findings.push({
        rule: "shell/commerce-free",
        file,
        message: `renders ${summary} with no shell gate in the file`,
        fix: "Gate the words behind useShell()/isStoreShell() (or the .commerce class), or allowlist the file with the reason they never render in the shell and the exact `hits`.",
        hits,
      });
    }
    return { findings, info: [`${files.length} shell-reachable files scanned; ${guarded} carry commerce words behind a shell gate (not failed; review them with the allowlist when tightening).`] };
  },
};

// ── legal/privacy-terms-reachable ───────────────────────────────────────────

function linksTo(ctx: Ctx, files: string[], path: string): boolean {
  const re = new RegExp(`(?:^|https?://[^/"'\`]+)${path}(?:[/?#"'\`]|$)`);
  return files.some((f) => ctx.strings(f).some((s) => re.test(s.text)));
}

function pagesMatching(ctx: Ctx, configured: string[] | undefined, re: RegExp): string[] {
  if (configured) return configured.filter((f) => ctx.exists(f));
  return ctx.pages().filter((p) => re.test(p.path)).map((p) => p.file);
}

export const legalReachable: Rule = {
  id: "legal/privacy-terms-reachable",
  title: "Privacy and Terms are reachable from the login and account screens",
  profiles: ["store-shell"],
  severity: "error",
  why: "App Store 5.1.1(i): the privacy policy (and terms) must be reachable in the app — on the sign-in screen AND the account screen.",
  run(ctx) {
    const findings: Finding[] = [];
    const login = pagesMatching(ctx, ctx.paths.loginPages, /(?:^|\/)(?:login|sign-?in)$/);
    const account = pagesMatching(ctx, ctx.paths.accountPages, /(?:^|\/)(?:settings|account)$/);
    if (!login.length) findings.push({ rule: "legal/privacy-terms-reachable", file: ctx.appDirs()[0] ?? ".", message: "no login page found", fix: "Set paths.loginPages to the sign-in page(s)." });
    if (!account.length) findings.push({ rule: "legal/privacy-terms-reachable", file: ctx.appDirs()[0] ?? ".", message: "no settings/account page found", fix: "Set paths.accountPages to the account screen(s)." });
    for (const page of [...login, ...account]) {
      const files = ctx.withImports(page, 3);
      const missing = ["/privacy", "/terms"].filter((p) => !linksTo(ctx, files, p));
      if (missing.length) {
        findings.push({ rule: "legal/privacy-terms-reachable", file: page, message: `no link to ${missing.join(" or ")} on this page or the components it imports`, fix: "Add Privacy and Terms links (a shared LegalLinks footer) to this screen." });
      }
    }
    return { findings };
  },
};

// ── account/deletion ────────────────────────────────────────────────────────

function deletionRoutes(ctx: Ctx) {
  const want = ctx.paths.deletionRoute;
  return ctx.routes().filter((r) => (want ? r.path === want : /\/(?:account\/delete|delete-account|account\/deletion|me\/delete)$/.test(r.path) || (/\/account$/.test(r.path) && /export\s+(?:async\s+)?function\s+DELETE/.test(ctx.read(r.file)))));
}

export const deletionRoute: Rule = {
  id: "account/deletion-route",
  title: "An in-app account deletion route exists, accepts the app's Bearer session, and is called from the UI",
  profiles: ["store-shell"],
  severity: "error",
  why: "App Store 5.1.1(v): real, immediate account deletion in the app (cookie or Bearer; Stripe cancel → storage → purge → auth delete).",
  run(ctx) {
    const routes = deletionRoutes(ctx);
    if (!routes.length) return { findings: [{ rule: "account/deletion-route", file: ctx.appDirs()[0] ?? ".", message: "no account deletion API route", fix: "Add POST /api/account/delete (or set paths.deletionRoute)." }] };
    const findings: Finding[] = [];
    for (const r of routes) {
      const src = ctx.read(r.file);
      if (!/export\s+(?:async\s+)?function\s+(?:POST|DELETE)|export\s+const\s+(?:POST|DELETE)\b/.test(src)) findings.push({ rule: "account/deletion-route", file: r.file, message: "the deletion route exports no POST/DELETE handler", fix: "Export POST (or DELETE)." });
      if (!/getAuthedUser|resolveAuthedUser|requireOwner|ownerContext|[Bb]earer|authorization/i.test(src)) findings.push({ rule: "account/deletion-route", file: r.file, message: "the deletion route only reads the cookie session", fix: "Resolve the caller with resolveAuthedUser (cookie OR Bearer) so the native app can delete too." });
    }
    const paths = routes.map((r) => r.path);
    const called = ctx.sourceFiles().concat(ctx.mobileFiles()).some((f) => !f.endsWith("/route.ts") && paths.some((p) => ctx.read(f).includes(p)));
    if (!called) findings.push({ rule: "account/deletion-route", file: routes[0].file, message: `nothing in the UI calls ${paths.join(", ")}`, fix: "Add the Delete account button (account settings) that posts to the route." });
    return { findings };
  },
};

export const wallExemptsAccount: Rule = {
  id: "account/wall-exempts-account",
  title: "A plan / trial wall keeps account settings, deletion, Privacy, Terms and sign-out reachable",
  profiles: ["store-shell"],
  severity: "error",
  why: "App Store 5.1.1(v): deletion must be reachable behind any paywall (AgentShift 4d2ad07).",
  run(ctx) {
    const cands = ["proxy.ts", "middleware.ts", "src/proxy.ts", "src/middleware.ts", ...ctx.sourceFiles().filter((f) => /(?:^|\/)(?:wall|paywall|trial-?wall|gate)\.tsx?$/.test(f))];
    const walls = Array.from(new Set(cands)).filter((f) => ctx.exists(f) && /redirect/i.test(ctx.read(f)) && /["'`]\/(?:upgrade|pricing|billing|subscribe)\b|trial_?ends?|trialEnded|planWall|paywall/i.test(ctx.read(f)));
    if (!walls.length) return { findings: [], skipped: "no plan/trial wall detected (proxy, middleware or a wall module)" };
    const findings: Finding[] = [];
    for (const f of walls) {
      const src = ctx.read(f);
      const missing = ["/privacy", "/terms", "settings|account"].filter((p) => !new RegExp(`["'\`/](?:${p})`).test(src));
      if (missing.length) findings.push({ rule: "account/wall-exempts-account", file: f, message: `the wall never exempts ${missing.join(", ")}`, fix: "List account settings, the deletion route, /privacy, /terms and sign-out in the wall's always-allowed paths." });
    }
    return { findings, info: [`walls: ${walls.join(", ")}`] };
  },
};

// ── auth/native-sign-out ────────────────────────────────────────────────────

export const nativeSignOut: Rule = {
  id: "auth/native-sign-out",
  title: "Client code signs out through the native handshake, never a raw auth.signOut()",
  profiles: ["store-shell"],
  severity: "error",
  why: "Inside the shell a global signOut() revokes the app's native session; the canvas then shows \"Couldn't open your canvas (401)\" (RealShift 2026-11-08, 3fbf9d0).",
  run(ctx) {
    const findings: Finding[] = [];
    for (const file of ctx.sourceFiles()) {
      if (!ctx.isClientFile(file)) continue;
      const src = ctx.read(file);
      if (!/\.auth\.signOut\s*\(/.test(src)) continue;
      if (/export\s+(?:async\s+)?function\s+signOutEverywhere|export\s+const\s+signOutEverywhere/.test(src)) continue;
      const sf = ctx.sf(file);
      const visit = (n: ts.Node) => {
        if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === "signOut" && /\.auth$/.test(n.expression.expression.getText(sf))) {
          findings.push({ rule: "auth/native-sign-out", file, line: ctx.lineOf(file, n.getStart(sf)), message: `raw ${n.getText(sf).slice(0, 60)}`, fix: "Call bridges.signOutEverywhere(supabase) (@allshift/platform/bridges): tells the app first, then signs out with local scope." });
        }
        ts.forEachChild(n, visit);
      };
      visit(sf);
    }
    return { findings };
  },
};

// ── checkout ────────────────────────────────────────────────────────────────

const CHECKOUT_RE = /checkout\.sessions\.create|billingPortal\.sessions\.create|subscriptions\.create|paymentIntents\.create|paymentLinks\.create/;

export const checkoutShellRefusal: Rule = {
  id: "checkout/shell-refusal",
  title: "Stripe checkout routes refuse the store shell (and Apple-billed accounts)",
  profiles: ["store-shell"],
  severity: "error",
  why: "A purchase in the app goes through Apple, never a web checkout (3.1.1); an Apple-billed account must not be billed twice (FundShift fix/iap).",
  run(ctx) {
    const findings: Finding[] = [];
    for (const r of ctx.routes()) {
      const src = ctx.read(r.file);
      if (!CHECKOUT_RE.test(src) || /webhook/i.test(r.path)) continue;
      if (!/isShellRequest|isStoreShell|shellCheckoutRefusal|x-shift-shell/.test(src)) findings.push({ rule: "checkout/shell-refusal", file: r.file, message: "starts a Stripe session without refusing the store shell", fix: "Return shellCheckoutRefusal(shell, req) (403) first." });
    }
    return { findings };
  },
};

export const checkoutDemoGuard: Rule = {
  id: "checkout/demo-guard",
  title: "Stripe routes refuse demo accounts",
  profiles: ["web"],
  severity: "error",
  why: "A persona playthrough opened a LIVE Checkout from a throwaway demo user and created a real Stripe customer (RealShift 67a83a1).",
  run(ctx) {
    const findings: Finding[] = [];
    for (const r of ctx.routes()) {
      const src = ctx.read(r.file);
      if (!CHECKOUT_RE.test(src) || /webhook/i.test(r.path)) continue;
      if (!/demoPaymentsBlocked|is_demo|isDemo|demoGuard/.test(src)) findings.push({ rule: "checkout/demo-guard", file: r.file, message: "starts a Stripe session without a demo-account check", fix: "Return demoPaymentsBlocked(db, user.id) (403) before any Stripe call." });
    }
    return { findings };
  },
};

// ── moderation/report-block ─────────────────────────────────────────────────

export const reportBlock: Rule = {
  id: "moderation/report-block",
  title: "User-to-user messaging has report and block",
  profiles: ["store-shell"],
  severity: "error",
  why: "App Store 1.2: any place one person's words reach another needs report + block, reviewed within 24 hours.",
  run(ctx) {
    if (ctx.opts.messaging === undefined) return { findings: [], skipped: "set `messaging: true|false` (does the product have user-to-user messaging?)" };
    if (!ctx.opts.messaging) return { findings: [], skipped: "no user-to-user messaging (say so in the App Review notes)" };
    const paths = ctx.routes().map((r) => r.path);
    const findings: Finding[] = [];
    if (!paths.some((p) => /report/.test(p))) findings.push({ rule: "moderation/report-block", file: ctx.appDirs()[0] ?? ".", message: "no report route", fix: "Add a report route (cleanReportReason / reportEmail from @allshift/platform/moderation)." });
    if (!paths.some((p) => /block/.test(p))) findings.push({ rule: "moderation/report-block", file: ctx.appDirs()[0] ?? ".", message: "no block route", fix: "Add a block route (threadState / visibleMessages from @allshift/platform/moderation)." });
    return { findings };
  },
};
