import ts from "typescript";
import type { Ctx } from "../ctx";
import type { Finding, Rule } from "../types";

/** Some product file imports @allshift/platform and uses one of these symbols. */
function usesPlatform(ctx: Ctx, re: RegExp): boolean {
  return [...ctx.sourceFiles(), ...ctx.routes().map((r) => r.file)].some((f) => {
    const src = ctx.read(f);
    return /@allshift\/platform/.test(src) && re.test(src);
  });
}

// ── ui/fixed-overlay-portals ────────────────────────────────────────────────

const FIXED_OVERLAY = /(?:^|\s)fixed(?:\s|$)/;
const COVERS = /(?:^|\s)(?:inset-0|inset-x-0|inset-y-0|bottom-0|top-0)(?:\s|$)/;

export const fixedOverlayPortals: Rule = {
  id: "ui/fixed-overlay-portals",
  title: "Every fixed overlay portals to <body>",
  profiles: ["web"],
  severity: "error",
  why: "A transformed / filtered / backdrop-filter ancestor (CanvasTransition, glass panels) becomes the containing block for `position: fixed`; RealShift's drawer rendered 7,000px off-screen and AgentShift's launcher was 59px tall in WebKit.",
  run(ctx) {
    const findings: Finding[] = [];
    for (const file of ctx.sourceFiles().filter((f) => /\.tsx$/.test(f))) {
      const src = ctx.read(file);
      if (!/\bfixed\b/.test(src)) continue;
      if (/createPortal\s*\(|<Portal\b|<\w*Portal\b|<Dialog(?:\.Portal)?\b|<Drawer\.Portal\b|ReactDOM\.createPortal/.test(src)) continue;
      const sf = ctx.sf(file);
      let count = 0;
      let first = 0;
      const visit = (n: ts.Node) => {
        if (ts.isJsxAttribute(n) && n.name.getText(sf) === "className" && n.initializer) {
          const text = n.initializer.getText(sf);
          if (FIXED_OVERLAY.test(text.replace(/["'`{}()]/g, " ")) && COVERS.test(text.replace(/["'`{}()]/g, " "))) {
            count++;
            first ||= ctx.lineOf(file, n.getStart(sf));
          }
        }
        if (ts.isPropertyAssignment(n) && n.name.getText(sf) === "position" && /["']fixed["']/.test(n.initializer.getText(sf))) {
          const obj = n.parent.getText(sf);
          if (/inset|top:\s*0|bottom:\s*0/.test(obj)) {
            count++;
            first ||= ctx.lineOf(file, n.getStart(sf));
          }
        }
        ts.forEachChild(n, visit);
      };
      visit(sf);
      if (count) findings.push({ rule: "ui/fixed-overlay-portals", file, line: first, message: `${count} fixed overlay${count > 1 ? "s" : ""} rendered in place (no createPortal in the file)`, fix: "Render the overlay with createPortal(…, document.body) after mount, or allowlist it with the reason it can never sit under a transformed ancestor." });
    }
    return { findings };
  },
};

// ── canvas/demo-throwaway ───────────────────────────────────────────────────

export const demoThrowaway: Rule = {
  id: "canvas/demo-throwaway",
  title: "A shared demo canvas never persists or restores",
  profiles: ["web"],
  severity: "error",
  why: "One shared demo account restored a desktop visitor's layout on an iPad and left 40% of the board empty (AgentShift M6); RealShift's rule: persist={!throwaway}.",
  run(ctx) {
    const findings: Finding[] = [];
    let mounts = 0;
    for (const file of ctx.sourceFiles().filter((f) => /\.[jt]sx$/.test(f))) {
      const src = ctx.read(file);
      if (!/<Canvas(?:Provider|Host)\b|<LivingCanvas\b/.test(src)) continue;
      const sf = ctx.sf(file);
      const visit = (n: ts.Node) => {
        if ((ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) && /^(?:CanvasProvider|CanvasHost|LivingCanvas)$/.test(n.tagName.getText(sf))) {
          mounts++;
          const persist = n.attributes.properties.find((p): p is ts.JsxAttribute => ts.isJsxAttribute(p) && p.name.getText(sf) === "persist");
          if (persist) {
            const init = persist.initializer;
            const literalTrue = !init || (ts.isJsxExpression(init) && init.expression?.kind === ts.SyntaxKind.TrueKeyword);
            if (literalTrue) findings.push({ rule: "canvas/demo-throwaway", file, line: ctx.lineOf(file, n.getStart(sf)), message: `<${n.tagName.getText(sf)} persist> is always on, demo included`, fix: "Pass persist={!throwaway} and savedSession only when not throwaway (isThrowawayDemo + canvasPersistence from @allshift/platform/demo)." });
          }
        }
        ts.forEachChild(n, visit);
      };
      visit(sf);
    }
    return mounts ? { findings } : { findings, skipped: "no living-canvas mount" };
  },
};

// ── bot/shell-exempt-first ──────────────────────────────────────────────────

function functionBodies(ctx: Ctx, file: string, name: string): Array<{ text: string; line: number }> {
  const sf = ctx.sf(file);
  const out: Array<{ text: string; line: number }> = [];
  const visit = (n: ts.Node) => {
    if (ts.isFunctionDeclaration(n) && n.name?.text === name && n.body) out.push({ text: n.body.getText(sf), line: ctx.lineOf(file, n.getStart(sf)) });
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === name && n.initializer) out.push({ text: n.initializer.getText(sf), line: ctx.lineOf(file, n.getStart(sf)) });
    if (ts.isPropertyAssignment(n) && n.name.getText(sf) === name) out.push({ text: n.initializer.getText(sf), line: ctx.lineOf(file, n.getStart(sf)) });
    if (ts.isMethodDeclaration(n) && n.name.getText(sf) === name && n.body) out.push({ text: n.body.getText(sf), line: ctx.lineOf(file, n.getStart(sf)) });
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

export const botShellExempt: Rule = {
  id: "bot/shell-exempt-first",
  title: "The bot filter exempts the store shell FIRST",
  profiles: ["web"],
  severity: "error",
  why: "WKWebView reports a zero-size outer window: RealShift's bot filter silently dropped 100% of iOS-app error reports from 11/14 to 11/28.",
  run(ctx) {
    const findings: Finding[] = [];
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
  },
};

// ── errors/fetch-before-beacon ──────────────────────────────────────────────

export const fetchBeforeBeacon: Rule = {
  id: "errors/fetch-before-beacon",
  title: "Telemetry uses fetch(keepalive) first; sendBeacon only as a fallback",
  profiles: ["web"],
  severity: "error",
  why: "navigator.sendBeacon is a silent black hole in WKWebView (Apple WebView law #3): zero iPad reports ever landed while beacons were first.",
  run(ctx) {
    const findings: Finding[] = [];
    for (const file of ctx.sourceFiles()) {
      if (!/sendBeacon/.test(ctx.read(file))) continue;
      const sf = ctx.sf(file);
      const visit = (n: ts.Node) => {
        if (ts.isPropertyAccessExpression(n) && n.name.text === "sendBeacon" && ts.isCallExpression(n.parent) && n.parent.expression === n) {
          let ok = false;
          for (let p: ts.Node | undefined = n.parent; p; p = p.parent) {
            if (ts.isCatchClause(p)) { ok = true; break; }
            if (ts.isCallExpression(p) && ts.isPropertyAccessExpression(p.expression) && p.expression.name.text === "catch" && p.arguments.some((a) => a.pos <= n.pos && n.end <= a.end)) { ok = true; break; }
            if ((ts.isFunctionDeclaration(p) || ts.isVariableDeclaration(p)) && p.name && /beacon|fallback/i.test(p.name.getText(sf))) { ok = true; break; }
          }
          if (!ok) findings.push({ rule: "errors/fetch-before-beacon", file, line: ctx.lineOf(file, n.getStart(sf)), message: "sendBeacon is called outside a fetch failure path", fix: "Send with fetch(url, { keepalive: true }) and call sendBeacon only in its .catch (createClientErrorReporter does this)." });
        }
        ts.forEachChild(n, visit);
      };
      visit(sf);
    }
    return { findings };
  },
};

export const errorsBotFiltered: Rule = {
  id: "errors/bot-filtered",
  title: "The client error reporter drops crawler renders and unload aborts",
  profiles: ["web"],
  severity: "error",
  why: "Deploy-triggered crawlers and \"Failed to fetch\" on navigation filled error_events with noise and paged Tyler (RealShift 2026-11-14).",
  run(ctx) {
    const findings: Finding[] = [];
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
  },
};

// ── cron ────────────────────────────────────────────────────────────────────

const CRON_GUARD = /requireCron|verifyCron|isAuthorizedCron|cronGuard|withCron|requireCronAuth|authorizeCron|CRON_SECRET/;

function cronPaths(ctx: Ctx): string[] {
  const out: string[] = [];
  for (const f of ["vercel.json", "../vercel.json"]) {
    if (!ctx.exists(f)) continue;
    try {
      const j = JSON.parse(ctx.read(f)) as { crons?: Array<{ path?: string }> };
      for (const c of j.crons ?? []) if (c.path) out.push(c.path.split("?")[0]);
    } catch {
      /* not JSON */
    }
  }
  return out;
}

export const cronGuarded: Rule = {
  id: "cron/guarded",
  title: "Every cron route checks the cron secret",
  profiles: ["web"],
  severity: "error",
  why: "An unguarded cron is a public trigger for bulk email, SMS and model spend.",
  run(ctx) {
    const scheduled = new Set(cronPaths(ctx));
    const routes = ctx.routes().filter((r) => /\/cron(?:\/|$)/.test(r.path) || scheduled.has(r.path));
    if (!routes.length) return { findings: [], skipped: "no cron routes" };
    const findings = routes
      .filter((r) => !CRON_GUARD.test(ctx.read(r.file)))
      .map((r) => ({ rule: "cron/guarded", file: r.file, message: `${r.path} runs without a cron-secret check`, fix: "Start the handler with `const denied = requireCron(req); if (denied) return denied` (@allshift/platform/cron)." }));
    const missing = [...scheduled].filter((p) => !ctx.routes().some((r) => r.path === p));
    return { findings, info: missing.length ? [`vercel.json schedules paths with no route file: ${missing.join(", ")}`] : [] };
  },
};

export const cronFailClosed: Rule = {
  id: "cron/fail-closed",
  title: "Cron auth fails closed and compares in constant time",
  profiles: ["web"],
  severity: "error",
  why: "A missing CRON_SECRET must never open the endpoint, and `!==` leaks the secret by timing (AgentShift/FundShift rule; RealShift's verifyCron was behind).",
  run(ctx) {
    const findings: Finding[] = [];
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
  },
};

// ── auth/no-bearer-service-role ─────────────────────────────────────────────

const SERVICE_CLIENT = /\b(?:adminClient|supabaseAdmin|serviceClient|svc|admin|createServiceClient\(\)|createAdminClient\(\)|getServiceClient\(\)|getAdminClient\(\)|serviceRoleClient)\b/;

export const noBearerServiceRole: Rule = {
  id: "auth/no-bearer-service-role",
  title: "A Bearer token never yields a service-role client",
  profiles: ["web"],
  severity: "error",
  why: "Handing the RLS-off client to a Bearer caller made every mobile route an IDOR with any valid token (RealShift security audit 2026-11-26, a29c225).",
  run(ctx) {
    const findings: Finding[] = [];
    for (const file of ctx.sourceFiles()) {
      const src = ctx.read(file);
      if (!/Bearer|bearerToken|authorization/i.test(src)) continue;
      const sf = ctx.sf(file);
      const visit = (n: ts.Node) => {
        if (ts.isFunctionDeclaration(n) || ts.isArrowFunction(n) || ts.isFunctionExpression(n) || ts.isMethodDeclaration(n)) {
          const body = n.body?.getText(sf) ?? "";
          if (/["'`]Bearer |bearerToken\(|replace\(\/\^Bearer/i.test(body) && /getUser\s*\(/.test(body)) {
            const check = (r: ts.Node) => {
              if (ts.isReturnStatement(r) && r.expression && ts.isObjectLiteralExpression(r.expression)) {
                for (const p of r.expression.properties) {
                  const v = ts.isPropertyAssignment(p) ? p.initializer.getText(sf) : ts.isShorthandPropertyAssignment(p) ? p.name.getText(sf) : "";
                  const key = p.name?.getText(sf) ?? "";
                  if (/^(?:db|supabase|client|sb)$/.test(key) && SERVICE_CLIENT.test(v)) {
                    findings.push({ rule: "auth/no-bearer-service-role", file, line: ctx.lineOf(file, r.getStart(sf)), message: `the Bearer path returns ${key}: ${v.slice(0, 40)} (service role, RLS off)`, fix: "Return an anon-key client carrying the caller's JWT (resolveAuthedUser + userClientForToken, @allshift/platform/auth)." });
                  }
                }
              }
              if (r !== n && (ts.isFunctionDeclaration(r) || ts.isArrowFunction(r) || ts.isFunctionExpression(r))) return;
              ts.forEachChild(r, check);
            };
            ts.forEachChild(n, check);
          }
        }
        if (ts.isCallExpression(n) && /createClient$/.test(n.expression.getText(sf))) {
          const t = n.getText(sf);
          if (/SERVICE_ROLE/.test(t) && /Authorization\s*:\s*`Bearer \$\{/.test(t)) findings.push({ rule: "auth/no-bearer-service-role", file, line: ctx.lineOf(file, n.getStart(sf)), message: "a service-role client is built carrying a user's Bearer token", fix: "Build user clients with the ANON key; the service role never carries a caller's token." });
        }
        ts.forEachChild(n, visit);
      };
      visit(sf);
    }
    return { findings };
  },
};

// ── rate limits ─────────────────────────────────────────────────────────────

/** Something in the route body spends money: model tokens, TTS/STT, email/SMS/voice, fax, paid data APIs. */
export const COST_RE =
  /new Anthropic|anthropic\.messages|\.messages\.(?:create|stream)\(|callShift\(|runConcierge\(|streamText\(|generateText\(|generateObject\(|new OpenAI|openai\.|sendEmail\(|send[A-Z]\w*Email\(|resend\.emails|synthesizeSpeech|textToSpeech|\btts\(|transcribe\(|elevenlabs|api\.elevenlabs|sendSms\(|sendLineSms|placeCall|sendFax|generateLink\(|rentcast|attom|batchdata|tavily|heygen|voyage/i;
export const GUARD_RE =
  /checkRateLimit|rateLimit|ratelimit|RateLimit|checkNamed|CRON_SECRET|new Map<string,\s*\{\s*(?:n|count|hits)\s*:|new Map<string,\s*number\[\]>|checkAnonRateLimit|checkIdentifierRateLimit|checkAiDailyBudget|aiBudget|requireCron|verifyCron|isAuthorizedCron|readTwilioWebhook|validateRequest|verify[A-Za-z]*Signature|constructEvent|verifyWebhook|verifyPartner|[Tt]wilioSignature|x-twilio-signature|requireAdmin|isAdmin\(|requireFounder|isFounder\(|isFounderEmail|ownerContext|withPartyLink|withRateLimit|limiter\./;

export const spendRoutesLimited: Rule = {
  id: "ratelimit/spend-routes",
  title: "Every route that spends money is rate limited (or signed-caller only)",
  profiles: ["web", "ai-routes"],
  severity: "error",
  why: "One looping client can burn the shared model / SMS / TTS budget; the limiter is the floor (AgentShift rate-limit coverage, FundShift spend caps).",
  run(ctx) {
    const findings: Finding[] = [];
    for (const r of ctx.routes()) {
      const src = ctx.read(r.file);
      if (!COST_RE.test(src) || GUARD_RE.test(src)) continue;
      // A route that only delegates to a local helper which applies the limit is fine.
      const viaHelper = ctx.withImports(r.file, 1).slice(1).some((f) => GUARD_RE.test(ctx.read(f)) && /export/.test(ctx.read(f)) && /checkRateLimit|rateLimit/.test(ctx.read(f)) && /with|guard|limit/i.test(f));
      if (viaHelper) continue;
      findings.push({ rule: "ratelimit/spend-routes", file: r.file, message: `${r.path} spends (${(src.match(COST_RE) ?? [""])[0]}) without a rate limit`, fix: "Check createRateLimiter(...).check(getRateLimitKey(req, user.id), budget) and return rateLimitResponse(resetAt) when not allowed." });
    }
    return { findings };
  },
};

export const noPrivateLimiter: Rule = {
  id: "ratelimit/no-private-limiter",
  title: "No route keeps a private per-instance limiter",
  profiles: ["web"],
  severity: "warn",
  why: "A route-local Map is per-instance only; a burst over a few warm lambdas gets a few times the budget. One seam meters across instances (Upstash).",
  run(ctx) {
    const findings = ctx
      .routes()
      .filter((r) => /new Map<string,\s*\{\s*(?:n|count|hits)\s*:|new Map<string,\s*number\[\]>/.test(ctx.read(r.file)))
      .map((r) => ({ rule: "ratelimit/no-private-limiter", file: r.file, message: "keeps its own in-memory limiter", fix: "Use the product's createRateLimiter seam (@allshift/platform/rate-limit)." }));
    return { findings };
  },
};

// ── ai/shell-app-rule ───────────────────────────────────────────────────────

const MODEL_CALL = /new Anthropic|anthropic\.messages|\.messages\.(?:create|stream)\(|callShift\(|runConcierge\(|streamText\(|generateText\(|from ["']@anthropic-ai\/sdk["']/;

export const aiShellAppRule: Rule = {
  id: "ai/shell-app-rule",
  title: "Every user-facing AI route pushes the shell APP RULE",
  profiles: ["ai-routes", "store-shell"],
  requireAllProfiles: true,
  severity: "error",
  why: "The companion had no copy of the rule and sold plans inside the app (RealShift 3fbf9d0); the model must hear the 3.1.1 rule on every shell request.",
  run(ctx) {
    const findings: Finding[] = [];
    for (const r of ctx.routes()) {
      if (/\/(?:cron|webhooks?|admin|internal)(?:\/|$)/.test(r.path)) continue;
      const files = ctx.withImports(r.file, 1);
      const src = ctx.read(r.file);
      if (!MODEL_CALL.test(src) && !files.slice(1).some((f) => MODEL_CALL.test(ctx.read(f)) && /\/(?:shift|brain|ai|chat|companion|concierge)/i.test(f))) continue;
      if (files.some((f) => /SHELL_APP_RULE|appRule|shellAppRule|APP RULE/.test(ctx.read(f)))) continue;
      findings.push({ rule: "ai/shell-app-rule", file: r.file, message: `${r.path} calls a model without the shell APP RULE`, fix: "When shell.isShellRequest(req), append shell.appRule as the LAST system block (createShell(config).appRule)." });
    }
    return { findings };
  },
};

// ── comms/single-send-gate ──────────────────────────────────────────────────

const PROVIDER_RE = /from\s+["'](?:resend|twilio|@sendgrid\/mail|postmark|nodemailer|telnyx)["']|require\(["'](?:resend|twilio)["']\)|api\.resend\.com|api\.twilio\.com|api\.telnyx\.com|new Resend\(/;

export const singleSendGate: Rule = {
  id: "comms/single-send-gate",
  title: "Email / SMS providers are called from the send gate only",
  profiles: ["web"],
  severity: "warn",
  why: "Consent, opt-out, quiet hours, demo/review-account suppression and sender identity live in ONE gate; a direct provider call skips them (FundShift fix wave; AgentShift never-mail-the-review-account).",
  run(ctx) {
    const files = [...ctx.sourceFiles(), ...ctx.walk("app/api"), ...ctx.walk("src/app/api")].filter((f, i, a) => a.indexOf(f) === i && PROVIDER_RE.test(ctx.read(f)));
    const gates = ctx.paths.sendGates ?? files.filter((f) => /(?:^|\/)lib\/(?:[^/]+\/)?(?:email|mail|sms|comms|notify|send|twilio|resend|messaging)[^/]*\.[jt]s$/.test(f));
    const findings = files
      .filter((f) => !gates.includes(f))
      .map((f) => ({ rule: "comms/single-send-gate", file: f, message: "calls an email/SMS provider directly", fix: `Send through the gate (${gates.join(", ") || "declare paths.sendGates"}) so consent and suppression apply.` }));
    return { findings, info: [`send gates: ${gates.join(", ") || "none"}`] };
  },
};

// ── platform/local-copies ───────────────────────────────────────────────────

const PLATFORM_SYMBOLS: Array<[RegExp, string]> = [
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
  [/^(?:getAuthedUser|seatActivation|sessionProvesEmail|authMethodsOf)$/, "auth"],
];

export const localCopies: Rule = {
  id: "platform/local-copies",
  title: "Platform modules are imported from @allshift/platform, not copied",
  profiles: ["web"],
  severity: "warn",
  why: "Copy-paste is how the family drifted (botSignals, rate limits, cron auth, IAP). After a product migrates, raise this rule to error.",
  run(ctx) {
    const findings: Finding[] = [];
    for (const file of ctx.sourceFiles()) {
      const src = ctx.read(file);
      if (/@allshift\/platform/.test(src) && !/export\s+(?:async\s+)?function/.test(src)) continue;
      const sf = ctx.sf(file);
      const names: string[] = [];
      for (const st of sf.statements) {
        const exported = ts.canHaveModifiers(st) && ts.getModifiers(st)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
        if (!exported) continue;
        if (ts.isFunctionDeclaration(st) && st.name) names.push(st.name.text);
        if (ts.isVariableStatement(st)) for (const d of st.declarationList.declarations) if (ts.isIdentifier(d.name) && d.initializer && !/^create(?:Shell|Bridges|BotSignals|ClientErrorReporter|NativeSpeech|RateLimiter)\(|^definePlatform\(|shell\.|bridges\.|platform\./.test(d.initializer.getText(sf))) names.push(d.name.text);
      }
      const hits = new Map<string, string[]>();
      for (const n of names) for (const [re, mod] of PLATFORM_SYMBOLS) if (re.test(n)) hits.set(mod, [...(hits.get(mod) ?? []), n]);
      for (const [mod, ns] of hits) findings.push({ rule: "platform/local-copies", file, message: `local copy of ${ns.join(", ")}`, fix: `Delete it and import from @allshift/platform/${mod.split(" ")[0]} (docs/PLATFORM.md migration guide).` });
    }
    return { findings };
  },
};
