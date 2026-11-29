'use strict';

// src/config.ts
var PlatformConfigError = class extends Error {
  problems;
  constructor(problems) {
    super(`definePlatform: invalid config
  - ${problems.join("\n  - ")}`);
    this.name = "PlatformConfigError";
    this.problems = problems;
  }
};
var HOST_RE = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
var BUNDLE_RE = /^[a-z][a-z0-9]*(?:\.[a-z0-9][a-z0-9-]*)+$/i;
function validatePlatformConfig(input) {
  const p = [];
  const c = input ?? {};
  const str = (v) => typeof v === "string" && v.trim() !== "";
  if (!c.product || !str(c.product.name)) p.push('product.name is required (e.g. "RealShift")');
  if (!c.product || !str(c.product.slug) || !/^[a-z][a-z0-9-]*$/.test(c.product.slug)) {
    p.push('product.slug must be lower-case letters/digits/dashes (e.g. "realshift")');
  }
  const s = c.shell;
  if (!s) p.push("shell is required (uaToken, cookie, bridgePrefix)");
  else {
    if (!str(s.uaToken) || !/^[A-Za-z][A-Za-z0-9]*App$/.test(s.uaToken)) {
      p.push(`shell.uaToken must be one word ending in "App" with no "/" or version (got ${JSON.stringify(s.uaToken)}); the native app appends "<token>/<ver>"`);
    }
    if (!str(s.cookie) || !/^[a-z][a-z0-9_]*$/.test(s.cookie)) p.push(`shell.cookie must be a lower-case cookie name like "rs_shell" (got ${JSON.stringify(s.cookie)})`);
    if (s.header !== void 0 && (!str(s.header) || !/^[a-z][a-z0-9-]*$/.test(s.header))) {
      p.push(`shell.header must be a lower-case header name (got ${JSON.stringify(s.header)})`);
    }
    if (s.attr !== void 0 && (!str(s.attr) || !/^data-[a-z][a-z0-9-]*$/.test(s.attr))) {
      p.push(`shell.attr must be a data-* attribute (got ${JSON.stringify(s.attr)})`);
    }
    if (!str(s.bridgePrefix) || !/^[a-z]{2,4}$/.test(s.bridgePrefix)) {
      p.push(`shell.bridgePrefix must be 2-4 lower-case letters like "rs" (got ${JSON.stringify(s.bridgePrefix)})`);
    }
  }
  const h = c.hosts;
  if (!h || !str(h.canonical)) p.push('hosts.canonical is required (e.g. "realshiftapp.com")');
  else {
    for (const host of [h.canonical, ...h.allowed ?? []]) {
      if (typeof host !== "string" || !HOST_RE.test(host)) p.push(`hosts: ${JSON.stringify(host)} is not a bare lower-case host name (no scheme, port or path)`);
    }
    for (const suf of h.previewSuffixes ?? []) {
      if (typeof suf !== "string" || !/^[-.][a-z0-9.-]+\.[a-z]{2,63}$/.test(suf)) {
        p.push(`hosts.previewSuffixes: ${JSON.stringify(suf)} must start with "-" or "." and end in a domain (e.g. "-team.vercel.app")`);
      }
    }
  }
  if (!str(c.supportEmail) || !EMAIL_RE.test(c.supportEmail)) p.push("supportEmail must be an email address");
  const plans = c.plans;
  if (plans) {
    if (!Array.isArray(plans.order) || plans.order.length === 0) p.push("plans.order must list the plan ladder, lowest first");
    else {
      if (new Set(plans.order).size !== plans.order.length) p.push("plans.order has a duplicate plan");
      if (!plans.order.includes(plans.baseline)) p.push(`plans.baseline ${JSON.stringify(plans.baseline)} is not in plans.order`);
    }
  }
  const a = c.apple;
  if (a) {
    if (!str(a.bundleId) || !BUNDLE_RE.test(a.bundleId)) p.push(`apple.bundleId must be a reverse-DNS id (got ${JSON.stringify(a.bundleId)})`);
    const ids = Object.keys(a.products ?? {});
    if (ids.length === 0) p.push("apple.products must list at least one App Store product id");
    for (const id of ids) {
      if (str(a.bundleId) && !id.startsWith(`${a.bundleId}.`)) p.push(`apple.products: ${id} does not start with the bundle id "${a.bundleId}."`);
      const prod = a.products[id];
      if (!prod || !str(prod.plan)) p.push(`apple.products["${id}"].plan is required`);
      else if (!plans) p.push("apple.products need plans.order so a grant can be ranked against Stripe/seat plans");
      else if (Array.isArray(plans.order) && !plans.order.includes(prod.plan)) p.push(`apple.products["${id}"].plan ${JSON.stringify(prod.plan)} is not in plans.order`);
      if (prod?.interval !== void 0 && prod.interval !== "month" && prod.interval !== "year") p.push(`apple.products["${id}"].interval must be "month" or "year"`);
    }
    if (a.onStripeBilled !== void 0 && a.onStripeBilled !== "refuse" && a.onStripeBilled !== "raise-only") p.push('apple.onStripeBilled must be "refuse" or "raise-only"');
  }
  const rl = c.rateLimit;
  const budget = (v) => !!v && typeof v === "object" && Number.isInteger(v.limit) && v.limit > 0 && Number.isFinite(v.windowMs) && v.windowMs > 0;
  if (rl?.limits) {
    for (const [k, v] of Object.entries(rl.limits)) if (!budget(v)) p.push(`rateLimit.limits["${k}"] needs a positive integer limit and a positive windowMs`);
  }
  if (rl?.defaultLimit && !budget(rl.defaultLimit)) p.push("rateLimit.defaultLimit needs a positive integer limit and a positive windowMs");
  if (c.errors?.endpoint !== void 0 && (!str(c.errors.endpoint) || !c.errors.endpoint.startsWith("/"))) p.push('errors.endpoint must be a same-origin path starting with "/"');
  return p;
}
function deepFreeze(o) {
  if (o && typeof o === "object" && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
}
function shellNames(s) {
  const pre = s.bridgePrefix;
  return {
    uaToken: s.uaToken,
    cookie: s.cookie,
    header: s.header ?? "x-shift-shell",
    attr: s.attr ?? "data-shell",
    bridgePrefix: pre,
    iapMessage: `${pre}:subscribe`,
    signOutMessage: `${pre}:signout`,
    speechMessage: `${pre}:speech`,
    iapFlag: `__${pre.toUpperCase()}_IAP`,
    speechFlag: `__${pre.toUpperCase()}_SPEECH`,
    speechCallback: `__${pre}Speech`
  };
}
function definePlatform(input) {
  const problems = validatePlatformConfig(input);
  if (problems.length) throw new PlatformConfigError(problems);
  const a = input.apple;
  const cfg = {
    product: { name: input.product.name, slug: input.product.slug },
    shell: shellNames(input.shell),
    hosts: {
      canonical: input.hosts.canonical,
      allowed: Array.from(/* @__PURE__ */ new Set([input.hosts.canonical, ...input.hosts.allowed ?? []])),
      previewSuffixes: [...input.hosts.previewSuffixes ?? []]
    },
    supportEmail: input.supportEmail.trim().toLowerCase(),
    plans: input.plans ? { order: [...input.plans.order], baseline: input.plans.baseline } : null,
    apple: a ? {
      bundleId: a.bundleId,
      products: Object.fromEntries(
        Object.entries(a.products).map(([id, prod]) => [id, { plan: prod.plan, interval: prod.interval ?? "month", kind: prod.kind ?? "account" }])
      ),
      onStripeBilled: a.onStripeBilled ?? "refuse"
    } : null,
    rateLimit: {
      limits: { ...input.rateLimit?.limits ?? {} },
      defaultLimit: input.rateLimit?.defaultLimit ?? { limit: 30, windowMs: 60 * 60 * 1e3 }
    },
    errors: { endpoint: input.errors?.endpoint ?? "/api/observability/report" },
    __platform: true
  };
  return deepFreeze(cfg);
}
function planRank(config, plan) {
  if (!plan || !config.plans) return -1;
  return config.plans.order.indexOf(plan);
}

// src/shell.ts
var IOS_BROWSERS = /CriOS|FxiOS|FxIOS|EdgiOS/;
function isAppleWebViewUA(ua) {
  if (!ua) return false;
  return /AppleWebKit/.test(ua) && !/Safari\//.test(ua) && !IOS_BROWSERS.test(ua);
}
function isAndroidWebViewUA(ua) {
  return !!ua && /; wv\)/.test(ua);
}
function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function shellAppRule(productName) {
  return `

APP RULE (overrides everything above): the user is inside the ${productName} mobile app. Do not use the words plan, tier, pricing, price, cost, upgrade, subscription, billing, or Stripe, and never say where anything can be bought. If the user asks about any of those, reply only: "That is not something I can help with in the app." then offer what you can do for them. If something is not available to this account, say only that it is not included in their account. Never suggest opening Settings or the website for it.`;
}
function createShell(config) {
  const { uaToken, header, cookie, attr } = config.shell;
  const tokenRe = new RegExp(`${escapeRe(uaToken)}/`);
  const cookieRe = new RegExp(`(?:^|;\\s*)${escapeRe(cookie)}=1(?:;|$)`);
  const isShellUA = (ua) => {
    if (!ua) return false;
    if (ua.includes(uaToken)) return true;
    if (isAndroidWebViewUA(ua)) return true;
    return isAppleWebViewUA(ua);
  };
  const stampScript = `(function(){try{var u=navigator.userAgent||"";var s=u.indexOf(${JSON.stringify(uaToken)})>-1||/(?:^|;\\s*)${escapeRe(cookie)}=1(?:;|$)/.test(document.cookie||"")||/; wv\\)/.test(u)||("ReactNativeWebView" in window)||(/AppleWebKit/.test(u)&&!/Safari\\//.test(u)&&!/CriOS|FxiOS|FxIOS|EdgiOS/.test(u));if(s){document.documentElement.setAttribute(${JSON.stringify(attr)},"1");}}catch(e){}})();`;
  const datasetKey = attr.replace(/^data-/, "").replace(/-([a-z])/g, (_m, c) => c.toUpperCase());
  return {
    uaToken,
    header,
    cookie,
    attr,
    isNativeShellUA: (ua) => !!ua && tokenRe.test(ua),
    isShellUA,
    isShellRequest(h, cookieArg) {
      if (h.get(header)) return true;
      if (isShellUA(h.get("user-agent"))) return true;
      const c = cookieArg ?? h.get("cookie");
      return !!c && cookieRe.test(c);
    },
    detectShellClient() {
      if (typeof window === "undefined" || typeof document === "undefined") return false;
      try {
        const el = document.documentElement;
        if (el?.dataset?.[datasetKey] || el?.getAttribute?.(attr)) return true;
        if ("ReactNativeWebView" in window) return true;
        if (cookieRe.test(document.cookie || "")) return true;
        return isShellUA(navigator.userAgent);
      } catch {
        return false;
      }
    },
    stampScript,
    appRule: shellAppRule(config.product.name)
  };
}

// src/shell-copy.ts
var NOT_INCLUDED = "That isn\u2019t included in your account.";
var ACCESS_PAUSED = "Your account doesn\u2019t currently include access. Everything you built is still here.";
var PURCHASE_BLOCK_MESSAGE = {
  demo: "This sample account can\u2019t buy a plan.",
  founder: "Your account already includes everything.",
  external: "Your plan is billed outside the app.",
  seat: "Your plan is managed by your organization.",
  managed: "Your plan is billed outside the app."
};
var SHELL_FORBIDDEN_WORDS = /\b(price|prices|pricing|plan|plans|tier|tiers|upgrade|subscribe|subscription|billing|billed|stripe|checkout|trial|founding)\b|\$\d|on the web|website/i;
function createShellCopy(opts = {}) {
  for (const [k, v] of Object.entries(opts.shellFeature ?? {})) {
    if (SHELL_FORBIDDEN_WORDS.test(v)) throw new Error(`createShellCopy: shell line for "${k}" sells or names a plan: ${JSON.stringify(v)}`);
  }
  return {
    accessMessage(reason, { shell }) {
      if (shell) {
        if (reason === "trial_ended") return ACCESS_PAUSED;
        return opts.shellFeature?.[reason] ?? NOT_INCLUDED;
      }
      if (reason === "trial_ended") return opts.webTrialEnded ?? "Your trial has ended. Pick a plan to keep going.";
      return opts.webFeature?.[reason] ?? opts.webNotIncluded ?? "Your plan does not include this.";
    }
  };
}
function trialNotification(m, days) {
  if (m === "t0") return { title: "Your account access has paused", body: "Everything you built is still here." };
  const d = Math.max(0, Math.floor(days));
  return {
    title: `Your account access changes in ${d} day${d === 1 ? "" : "s"}`,
    body: "Everything you build stays where it is."
  };
}

// src/bridges.ts
function win() {
  return typeof window === "undefined" ? void 0 : window;
}
function webViewBridge() {
  const w = win();
  const b = w?.ReactNativeWebView;
  return b && typeof b.postMessage === "function" ? b : void 0;
}
function postToApp(message) {
  const b = webViewBridge();
  if (!b) return false;
  try {
    b.postMessage(JSON.stringify(message));
    return true;
  } catch {
    return false;
  }
}
var PLAN_REQUIRED_EVENT = "shift:plan-required";
function createBridges(config) {
  const { signOutMessage, iapMessage, iapFlag } = config.shell;
  const sellable = new Set(Object.values(config.apple?.products ?? {}).map((p) => p.plan));
  const nativeIapAvailable = () => {
    const w = win();
    return !!w && w[iapFlag] === true && !!webViewBridge();
  };
  return {
    signOutMessage,
    iapMessage,
    notifyShellSignOut: () => postToApp({ type: signOutMessage }),
    async signOutEverywhere(client, opts = {}) {
      const inApp = postToApp({ type: signOutMessage });
      try {
        await client.auth.signOut({ scope: opts.scope ?? "local" });
      } catch {
      }
      return inApp;
    },
    nativeIapAvailable,
    openNativeSubscribe(plan) {
      if (!nativeIapAvailable()) return false;
      const p = plan ?? null;
      return postToApp({ type: iapMessage, tier: p, plan: p });
    },
    nativePlanFor(plan) {
      return plan && sellable.has(plan) ? plan : null;
    },
    announcePlanRequired(plan) {
      if (!nativeIapAvailable()) return;
      try {
        window.dispatchEvent(new CustomEvent(PLAN_REQUIRED_EVENT, { detail: { plan: plan ?? null } }));
      } catch {
      }
    }
  };
}

// src/speech.ts
function createNativeSpeech(config) {
  const { speechMessage, speechFlag, speechCallback } = config.shell;
  const handlers = /* @__PURE__ */ new Map();
  let installedOn = null;
  let seq = 0;
  const w = () => typeof window === "undefined" ? void 0 : window;
  const available = () => {
    const x = w();
    return !!x && x[speechFlag] === true && !!x.ReactNativeWebView;
  };
  function install() {
    const x = w();
    if (!x || installedOn === x) return;
    installedOn = x;
    x[speechCallback] = (evt) => {
      const h = evt?.id ? handlers.get(evt.id) : void 0;
      if (h) h(evt);
    };
  }
  function post(msg) {
    try {
      w()?.ReactNativeWebView?.postMessage(JSON.stringify({ type: speechMessage, ...msg }));
    } catch {
    }
  }
  function requestPermission(timeoutMs = 6e4) {
    if (!available()) return Promise.resolve(false);
    install();
    const id = `perm-${++seq}`;
    return new Promise((resolve) => {
      const t = setTimeout(() => {
        handlers.delete(id);
        resolve(false);
      }, timeoutMs);
      handlers.set(id, (evt) => {
        if (evt.kind !== "permission") return;
        clearTimeout(t);
        handlers.delete(id);
        resolve(evt.granted);
      });
      post({ action: "permission", id });
    });
  }
  function createRecognition() {
    install();
    let id = null;
    let ended = false;
    const finals = [];
    const self = {
      continuous: false,
      interimResults: true,
      lang: "en-US",
      maxAlternatives: 1,
      onresult: null,
      onerror: null,
      onend: null,
      onstart: null,
      start() {
        if (id) return;
        if (!available()) {
          queueMicrotask(() => {
            self.onerror?.({ error: "not-supported", message: "No native recognizer" });
            self.onend?.();
          });
          return;
        }
        install();
        ended = false;
        finals.length = 0;
        id = `rec-${++seq}`;
        handlers.set(id, onEvent);
        post({ action: "start", id, lang: self.lang, interimResults: self.interimResults, continuous: self.continuous });
      },
      stop() {
        if (id) post({ action: "stop", id });
      },
      abort() {
        if (id) post({ action: "abort", id });
      }
    };
    function finish() {
      if (ended) return;
      ended = true;
      if (id) handlers.delete(id);
      id = null;
      self.onend?.();
    }
    function onEvent(evt) {
      switch (evt.kind) {
        case "start":
          self.onstart?.();
          return;
        case "result": {
          const r = { isFinal: evt.isFinal, 0: { transcript: evt.transcript, confidence: evt.confidence ?? -1 }, length: 1 };
          const resultIndex = finals.length;
          if (evt.isFinal) finals.push(r);
          if (self.interimResults || evt.isFinal) self.onresult?.({ resultIndex, results: [...finals, ...evt.isFinal ? [] : [r]] });
          return;
        }
        case "error":
          self.onerror?.({ error: evt.error, message: evt.message });
          finish();
          return;
        case "end":
          finish();
          return;
        default:
          return;
      }
    }
    return self;
  }
  return { message: speechMessage, available, requestPermission, createRecognition };
}
function preferServerRecognition(ua) {
  const u = ua ?? (typeof navigator === "undefined" ? null : navigator.userAgent);
  return isAppleWebViewUA(u);
}
function chooseSpeechEngine(env) {
  if (env.nativeAvailable) return "native";
  if (env.serverSupported && (!env.webSpeechAvailable || env.preferServer)) return "server";
  if (env.webSpeechAvailable) return "web";
  return null;
}
var MIN_BLOB_BYTES = 4e3;
var QUIET_RMS = 3e-3;
function shouldTranscribe(r) {
  if (r.aborted) return false;
  if (r.bytes < MIN_BLOB_BYTES) return false;
  if (r.sawSignal && r.peak < QUIET_RMS) return false;
  return true;
}
function cleanTranscript(raw) {
  const text = (raw ?? "").trim();
  const letters = text.replace(/[^\p{L}\p{N}]/gu, "");
  return letters.length < 2 ? "" : text;
}

// src/bot.ts
var UA_BOT = /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|prerender|puppeteer|playwright|phantomjs|selenium|screenshot|facebookexternalhit|whatsapp|telegram|discord|slack|twitter|linkedin|pinterest|embedly|vercel|python|go-http|java\/|curl|wget|axios|node-fetch|okhttp|scrapy|applebot|bingpreview|yandex|baidu|duckduck|gptbot|claudebot|ccbot/i;
var SERVER_BOT_UA = /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|pingdom|uptime|monitor|preview|prerender|puppeteer|playwright|phantomjs|selenium|screenshot|embedly|facebookexternalhit|whatsapp|telegram|discord|skype|slack|twitter|linkedin|pinterest|vercel|python-requests|python-urllib|go-http-client|java\/|libwww|curl\/|wget\/|axios|node-fetch|okhttp|scrapy|ahrefs|semrush|mj12|dotbot|petalbot|bytespider|gptbot|claudebot|anthropic|openai|ccbot|applebot|bingpreview|yandex|baidu|duckduck|censys|shodan|zgrab|masscan|nmap/i;
function isBotUserAgent(ua) {
  if (!ua) return true;
  return SERVER_BOT_UA.test(ua);
}
function isClientHangup(err) {
  const e = err;
  return e?.message === "aborted" || e?.code === "ECONNRESET" || e?.code === "ECONNABORTED";
}
function createBotSignals(opts) {
  let cached = null;
  let unloading = false;
  let installed = false;
  function install() {
    if (installed || typeof window === "undefined") return;
    installed = true;
    try {
      const mark = () => {
        unloading = true;
      };
      window.addEventListener("pagehide", mark);
      window.addEventListener("beforeunload", mark);
      window.addEventListener("pageshow", () => {
        unloading = false;
      });
    } catch {
    }
  }
  return {
    isLikelyBot() {
      if (typeof window === "undefined") return true;
      if (cached !== null) return cached;
      let bot = false;
      try {
        const ua = navigator.userAgent || "";
        if (opts.isShell()) bot = false;
        else if (!ua || UA_BOT.test(ua)) bot = true;
        else if (navigator.webdriver) bot = true;
        else if (/Chrome\//.test(ua) && !/Mobile|Android|iPhone|iPad/.test(ua) && (navigator.plugins?.length ?? 1) === 0) bot = true;
        else if (Array.isArray(navigator.languages) && navigator.languages.length === 0) bot = true;
        else if (window.outerWidth === 0 || window.outerHeight === 0) bot = true;
      } catch {
        bot = false;
      }
      cached = bot;
      return bot;
    },
    isUnloading() {
      install();
      return unloading;
    },
    reset() {
      cached = null;
      unloading = false;
      installed = false;
    }
  };
}

// src/errors.ts
function isProduction() {
  const p = globalThis.process;
  return p?.env?.NODE_ENV === "production";
}
function createClientErrorReporter(opts) {
  const max = opts.maxPerMinute ?? 10;
  const sent = [];
  const recent = /* @__PURE__ */ new Map();
  const enabled = opts.enabled ?? isProduction;
  function allowed(message, now) {
    const last = recent.get(message);
    if (last != null && now - last < 5e3) return false;
    recent.set(message, now);
    if (recent.size > 200) recent.delete(recent.keys().next().value);
    while (sent.length > 0 && now - sent[0] > 6e4) sent.shift();
    if (sent.length >= max) return false;
    sent.push(now);
    return true;
  }
  return function reportClientError(payload) {
    if (typeof window === "undefined") return;
    try {
      if (opts.signals && (opts.signals.isLikelyBot() || opts.signals.isUnloading())) return;
    } catch {
    }
    try {
      if (!enabled()) return;
    } catch {
      return;
    }
    try {
      const message = (payload.message || "Client error").slice(0, 2e3);
      if (!allowed(message, Date.now())) return;
      const path = payload.url ?? payload.route ?? window.location?.pathname ?? null;
      const body = JSON.stringify({
        ...payload,
        message,
        url: path,
        route: payload.route ?? path,
        context: { ...payload.context ?? {}, userAgent: (navigator.userAgent || "").slice(0, 300) }
      });
      const endpoint = opts.endpoint;
      const beacon = () => {
        try {
          navigator.sendBeacon?.(endpoint, new Blob([body], { type: "text/plain;charset=UTF-8" }));
        } catch {
        }
      };
      try {
        void fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=UTF-8" },
          body,
          keepalive: true
        }).catch(beacon);
      } catch {
        beacon();
      }
    } catch {
    }
  };
}
async function readClientErrorBody(req) {
  try {
    const parsed = JSON.parse(await req.text());
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
function clientReportLevel() {
  return "warning";
}
function clip(s, max) {
  if (!s) return null;
  return s.length > max ? s.slice(0, max) : s;
}

// src/rate-limit.ts
function processEnv() {
  const p = globalThis.process;
  return p?.env ?? {};
}
function createMemoryWindow() {
  const hits = /* @__PURE__ */ new Map();
  let lastSweep = 0;
  let sweepEvery = 6e4;
  const prune = (key, windowMs, now) => {
    const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    if (list.length === 0) hits.delete(key);
    else hits.set(key, list);
    return list;
  };
  return {
    check(key, { limit, windowMs }, now = Date.now()) {
      sweepEvery = Math.min(sweepEvery, windowMs);
      if (now - lastSweep >= sweepEvery || hits.size > 5e3) {
        lastSweep = now;
        for (const [k, list2] of hits) if (list2.every((t) => now - t >= windowMs)) hits.delete(k);
      }
      const list = prune(key, windowMs, now);
      if (list.length >= limit) {
        return { allowed: false, remaining: 0, resetAt: list[0] + windowMs };
      }
      list.push(now);
      hits.set(key, list);
      return { allowed: true, remaining: Math.max(0, limit - list.length), resetAt: list[0] + windowMs };
    }
  };
}
function upstashFromEnv(env = processEnv()) {
  const url = env.UPSTASH_REDIS_REST_URL ?? env.KV_REST_API_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN ?? env.KV_REST_API_TOKEN;
  return url && token ? { url: url.replace(/\/+$/, ""), token } : null;
}
function upstashBackend(cfg) {
  return {
    name: "upstash",
    async hit(key, { limit, windowMs }, now) {
      const windowStart = Math.floor(now / windowMs);
      const resetAt = (windowStart + 1) * windowMs;
      const redisKey = `rl:${cfg.namespace}:${key}:${windowStart}`;
      const f = cfg.fetch ?? fetch;
      const res = await f(`${cfg.url}/pipeline`, {
        method: "POST",
        headers: { Authorization: `Bearer ${cfg.token}`, "Content-Type": "application/json" },
        body: JSON.stringify([
          ["INCR", redisKey],
          ["PEXPIRE", redisKey, windowMs, "NX"]
        ]),
        // A slow Redis must not stall the request — fall open after the timeout.
        signal: AbortSignal.timeout(cfg.timeoutMs ?? 1500)
      });
      if (!res.ok) throw new Error(`upstash ${res.status}`);
      const data = await res.json();
      const count = data?.[0]?.result;
      if (typeof count !== "number") throw new Error(data?.[0]?.error ?? "upstash: no count");
      return { allowed: count <= limit, remaining: Math.max(0, limit - count), resetAt };
    }
  };
}
function createRateLimiter(opts) {
  const memory = createMemoryWindow();
  const env = opts.env ?? processEnv;
  const defaultLimit = opts.defaultLimit ?? { limit: 30, windowMs: 60 * 60 * 1e3 };
  const backend = () => {
    if (opts.backend === "memory") return null;
    if (opts.backend && opts.backend !== "auto") return opts.backend;
    const up = upstashFromEnv(env());
    return up ? upstashBackend({ ...up, namespace: opts.namespace }) : null;
  };
  async function check(key, o) {
    const b = backend();
    const now = Date.now();
    if (!b) return memory.check(key, o, now);
    try {
      return await b.hit(key, o, now);
    } catch (err) {
      try {
        opts.onBackendError?.(err);
      } catch {
      }
      return memory.check(key, o, now);
    }
  }
  return {
    check,
    checkNamed(name, identity) {
      const budget = opts.limits?.[name] ?? defaultLimit;
      return check(`${name}:${identity}`, budget);
    },
    backendName() {
      return backend()?.name ?? "memory";
    }
  };
}
function clientIp(req) {
  const forwarded = req.headers.get("x-forwarded-for");
  const first = forwarded ? forwarded.split(",")[0].trim() : "";
  return first || req.headers.get("x-real-ip")?.trim() || "unknown";
}
var ID_SEGMENT = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|(?=[A-Za-z_-]*\d)[A-Za-z0-9_-]{20,}|\d+)$/i;
function routeOf(url) {
  let path = "";
  try {
    if (typeof url === "string") path = new URL(url, "http://x").pathname;
    else path = url.nextUrl?.pathname ?? new URL(url.url, "http://x").pathname;
  } catch {
    path = "";
  }
  const parts = path.split("/").filter(Boolean).map((s) => ID_SEGMENT.test(s) ? ":id" : s);
  return parts.length ? `/${parts.join("/")}` : "/";
}
function getRateLimitKey(req, userId) {
  if (userId) return `user:${userId}:${routeOf(req)}`;
  return `ip:${clientIp(req)}`;
}
function rateLimitHeaders(resetAt, now = Date.now()) {
  const retryAfter = Math.max(1, Math.ceil((resetAt - now) / 1e3));
  return { "Retry-After": String(retryAfter), "X-RateLimit-Reset": String(Math.ceil(resetAt / 1e3)) };
}
function rateLimitResponse(resetAt, message = "Too many requests. Please slow down.") {
  return Response.json({ error: message }, { status: 429, headers: rateLimitHeaders(resetAt) });
}

// src/cron.ts
var enc = new TextEncoder();
function timingSafeEqualString(a, b) {
  const x = enc.encode(a);
  const y = enc.encode(b);
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}
function isAuthorizedCron(authorization, secret) {
  if (!secret) return false;
  return timingSafeEqualString(authorization ?? "", `Bearer ${secret}`);
}
function envSecret() {
  const p = globalThis.process;
  return p?.env?.CRON_SECRET;
}
function requireCron(req, opts = {}) {
  const secret = opts.secret === void 0 ? envSecret() : opts.secret;
  if (!secret) {
    (opts.log ?? console.error)("[cron-auth] CRON_SECRET is not set \u2014 rejecting cron request");
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isAuthorizedCron(req.headers.get("authorization"), secret)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  return null;
}
function createCronGuard(opts) {
  const routeFor = (name) => `${opts.routePrefix ?? "/api/cron"}/${name}`;
  const send = async (a) => {
    try {
      await opts.alert(a);
    } catch {
    }
  };
  class CronFailures {
    count = 0;
    first = null;
    name;
    constructor(name) {
      this.name = name;
    }
    /** Record a per-item failure. Accepts a PostgrestError-like or any thrown value. */
    add(err, context) {
      this.count++;
      if (this.first === null) {
        const msg = typeof err === "string" ? err : err?.message ?? String(err);
        this.first = context ? `${context}: ${msg}` : msg;
      }
    }
    /** Alert once (count + first message) if anything failed. */
    async flush() {
      if (this.count === 0) return;
      await send({
        level: "error",
        source: "cron",
        route: routeFor(this.name),
        message: `[cron/${this.name}] ${this.count} per-item quer${this.count === 1 ? "y" : "ies"} failed \u2014 first: ${this.first}`
      });
    }
  }
  async function cronQueryFailed(name, message, stack) {
    await send({ level: "error", source: "cron", route: routeFor(name), message: `[cron/${name}] query failed: ${message}`, stack: stack ?? null });
    return Response.json({ error: message }, { status: 500 });
  }
  async function runCron(name, body) {
    try {
      return await body();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await send({
        level: "error",
        source: "cron",
        route: routeFor(name),
        message: `[cron/${name}] unhandled error: ${message}`,
        stack: err instanceof Error ? err.stack ?? null : null
      });
      return Response.json({ error: message }, { status: 500 });
    }
  }
  return { CronFailures, cronQueryFailed, runCron };
}

// src/moderation.ts
var REPORT_REVIEW_HOURS = 24;
var REPORT_PROMISE = `Our team reviews every report within ${REPORT_REVIEW_HOURS} hours. The sender is not told who reported it.`;
var REPORT_REASONS = [
  { id: "spam", label: "Spam" },
  { id: "harassment", label: "Harassment or abuse" },
  { id: "offensive", label: "Offensive or inappropriate" },
  { id: "scam", label: "Scam or fraud" },
  { id: "other", label: "Something else" }
];
var MAX_REPORT_DETAILS = 800;
var MAX_REPORT_EXCERPT = 600;
function cleanReportReason(reason, details) {
  const picked = REPORT_REASONS.find((r) => r.id === reason) ?? REPORT_REASONS[REPORT_REASONS.length - 1];
  const extra = typeof details === "string" ? details.replace(/\s+/g, " ").trim().slice(0, MAX_REPORT_DETAILS) : "";
  return extra ? `${picked.label}: ${extra}` : picked.label;
}
function reportExcerpt(text) {
  return String(text ?? "").slice(0, MAX_REPORT_EXCERPT);
}
function moderationRecipients(supportEmail, alertEmails) {
  const extra = (alertEmails ?? "").split(",").map((s) => s.trim().toLowerCase()).filter((s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s));
  return Array.from(/* @__PURE__ */ new Set([supportEmail.trim().toLowerCase(), ...extra]));
}
function threadState(rows, viewerUserId, viewerRole, otherRole) {
  const blocked = rows.some((r) => r.blocker_user_id === viewerUserId && r.blocked_role === otherRole);
  const blockedByOthers = rows.some((r) => r.blocker_user_id !== viewerUserId && r.blocked_role === viewerRole);
  return { blocked, blockedByOthers, paused: blocked || blockedByOthers || rows.length > 0 };
}
function visibleMessages(messages, viewerRole, viewerBlocked) {
  if (!viewerBlocked) return messages;
  return messages.filter((m) => m.sender === viewerRole);
}
function canPost(state) {
  return !state.paused;
}
function canReport(item, reporter) {
  if (!item) return false;
  if (item.authorUserId && item.authorUserId === reporter.userId) return false;
  if (!item.authorUserId && item.authorRole === reporter.role) return false;
  return true;
}
function reportEmail(r) {
  const text = [
    `A ${r.what} was reported in ${r.productName}. Review within ${REPORT_REVIEW_HOURS} hours.`,
    "",
    `Report id: ${r.reportId}`,
    `Kind: ${r.kind} (${r.targetId})`,
    `Reported by: ${r.reporterRole}${r.reporterEmail ? ` <${r.reporterEmail}>` : ""}`,
    `Reported party: ${r.reportedRole ?? "unknown"}`,
    `Account: ${r.accountId ?? "unknown"}`,
    `Reason: ${r.reason}`,
    "",
    "Excerpt:",
    r.excerpt || "(empty)",
    "",
    "Resolve: set the report's status to reviewed / actioned / dismissed (service role)."
  ].join("\n");
  return { subject: `[${r.productName}] Reported ${r.what} \u2014 ${r.reason.slice(0, 60)}`, text };
}

// src/storage.ts
function ownsStoragePath(ownerId, path) {
  if (!ownerId || typeof path !== "string" || !path) return false;
  if (path.startsWith("/") || path.includes("\\")) return false;
  const parts = path.split("/");
  if (parts[0] !== ownerId || parts.length < 2) return false;
  return !parts.some((p) => p === ".." || p === "." || p === "");
}
var ForeignPathError = class extends Error {
  constructor() {
    super("That file does not belong to this account.");
    this.name = "ForeignPathError";
  }
};
function assertOwnedPath(ownerId, path) {
  if (!ownsStoragePath(ownerId, path)) throw new ForeignPathError();
  return path;
}
function ownsAllStoragePaths(ownerId, paths) {
  return paths.every((p) => p == null || ownsStoragePath(ownerId, p));
}

// src/hosts.ts
function safeNext(next, fallback = "/") {
  if (!next || typeof next !== "string") return fallback;
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  if (/[\u0000-\u001f]/.test(next)) return fallback;
  return next;
}
function isAllowedHost(config, host) {
  if (!host) return false;
  const h = host.trim().toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "");
  if (config.hosts.allowed.includes(h)) return true;
  return config.hosts.previewSuffixes.some((suf) => h.endsWith(suf) && h.length > suf.length);
}
function parse(url) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u : null;
  } catch {
    return null;
  }
}
function isExternalUrl(config, url) {
  const u = parse(url);
  if (!u) return false;
  return !isAllowedHost(config, u.hostname);
}
function publicBaseUrl(config, envValue) {
  const fallback = `https://${config.hosts.canonical}`;
  if (!envValue) return fallback;
  const u = parse(envValue.trim());
  if (!u) return fallback;
  const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
  if (local) return `${u.protocol}//${u.host}`;
  if (u.protocol !== "https:" || !isAllowedHost(config, u.hostname)) return fallback;
  return `https://${u.host}`;
}
function publicUrl(config, path, envValue) {
  const p = safeNext(path, "/");
  return `${publicBaseUrl(config, envValue)}${p}`;
}

// src/auth.ts
function bearerToken(headers) {
  const h = headers.get("authorization") ?? headers.get("Authorization") ?? "";
  if (!/^Bearer\s+/i.test(h)) return null;
  const t = h.replace(/^Bearer\s+/i, "").trim();
  return t || null;
}
async function resolveAuthedUser(request, deps) {
  const cookie = await deps.cookieSession();
  if (cookie.user) return { user: cookie.user, db: cookie.db, via: "cookie" };
  const token = bearerToken(request.headers);
  if (token) {
    let user = null;
    try {
      user = await deps.verifyAccessToken(token);
    } catch {
      user = null;
    }
    if (user) return { user, db: deps.userClientForToken(token), via: "bearer" };
  }
  return { user: null, db: cookie.db, via: null };
}
var norm = (s) => (s ?? "").trim().toLowerCase();
function seatActivation(seat, user) {
  if (seat.status === "revoked") return { ok: false, reason: "revoked" };
  const email_matches = norm(seat.email) !== "" && norm(seat.email) === norm(user.email);
  if (seat.auth_user_id === user.id) return { ok: true, email_matches, rebind: true };
  if (seat.auth_user_id) return { ok: false, reason: "other_account" };
  return { ok: true, email_matches, rebind: false };
}
var EMAIL_PROVING_METHODS = /* @__PURE__ */ new Set(["magiclink", "otp", "recovery", "invite", "oauth", "sso/saml"]);
function b64urlToString(s) {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=");
  if (typeof atob === "function") {
    const bin = atob(b64);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  }
  return Buffer.from(b64, "base64").toString("utf8");
}
function authMethodsOf(accessToken) {
  if (!accessToken) return [];
  const parts = accessToken.split(".");
  if (parts.length < 2) return [];
  try {
    const payload = JSON.parse(b64urlToString(parts[1]));
    if (!Array.isArray(payload.amr)) return [];
    return payload.amr.map((a) => a && typeof a === "object" ? String(a.method ?? "") : "").filter(Boolean);
  } catch {
    return [];
  }
}
function sessionProvesEmail(accessToken) {
  return authMethodsOf(accessToken).some((m) => EMAIL_PROVING_METHODS.has(m));
}
function escapeLikePattern(s) {
  return s.replace(/\\/g, "\\\\").replace(/[%_]/g, (m) => `\\${m}`).replace(/\*/g, "\\*");
}

// src/demo.ts
function isThrowawayDemo(input) {
  if (input.showcase) return true;
  if (!input.isDemo) return false;
  if (input.sharedDemo) return true;
  return !!input.demoPersona;
}
function canvasPersistence(throwaway, saved) {
  return { persist: !throwaway, savedSession: throwaway ? void 0 : saved };
}
var DEMO_PAYMENTS_MESSAGE = "Payments are disabled in the demo.";
async function demoPaymentsBlocked(db, userId, opts = {}) {
  const column = opts.column ?? "is_demo";
  try {
    const { data } = await db.from(opts.table ?? "profiles").select(column).eq(opts.idColumn ?? "id", userId).maybeSingle();
    if (!data?.[column]) return null;
  } catch {
    return null;
  }
  return Response.json({ error: DEMO_PAYMENTS_MESSAGE, demo: true }, { status: 403 });
}

// src/checkout.ts
var SHELL_CHECKOUT_MESSAGE = "Subscriptions in the app are made through the App Store.";
var APPLE_BILLED_MESSAGE = "This plan is billed through the App Store. Manage it in your Apple ID settings.";
function shellCheckoutRefusal(shell, req) {
  if (!shell.isShellRequest(req.headers)) return null;
  return Response.json({ error: SHELL_CHECKOUT_MESSAGE }, { status: 403 });
}
function appleBilledRefusal(billingSource) {
  if (billingSource !== "apple") return null;
  return Response.json({ error: APPLE_BILLED_MESSAGE }, { status: 409 });
}

// src/privacy.ts
var REDACTED_COLUMNS = /* @__PURE__ */ new Set([
  "access_token",
  "refresh_token",
  "token",
  "token_hash",
  "signin_token",
  "validation_code",
  "push_token",
  "lead_intake_token_hash",
  "embedding",
  "password",
  "secret",
  "api_key"
]);
var REDACTED = "[redacted]";
function redactRow(row, columns = REDACTED_COLUMNS) {
  const out = {};
  for (const [k, v] of Object.entries(row)) out[k] = columns.has(k) && v != null ? REDACTED : v;
  return out;
}
function checkDataCoverage(input) {
  const problems = [];
  for (const table of Object.keys(input.ownedTables).sort()) {
    if (!(table in input.exportTables) && !(table in input.excluded)) {
      problems.push(`owned table "${table}" (${input.ownedTables[table].join(", ")}) is neither exported nor excluded`);
    }
  }
  for (const [table, column] of Object.entries(input.exportTables)) {
    if (!input.ownedTables[table]?.includes(column)) problems.push(`export names ${table}.${column}, which is not an owner column of that table`);
  }
  for (const [table, why] of Object.entries(input.excluded)) {
    if (!why || why.trim().length < 10) problems.push(`excluded table "${table}" needs a written reason`);
  }
  for (const fk of input.accountForeignKeys ?? []) {
    if (fk.onDelete === "a" || fk.onDelete === "r") {
      problems.push(`${fk.table}.${fk.column} \u2192 ${fk.references} is ON DELETE ${fk.onDelete === "a" ? "NO ACTION" : "RESTRICT"}: account deletion would fail. Make it CASCADE or SET NULL.`);
    }
  }
  return problems;
}

// src/index.ts
function createClientPlatform(config, opts = {}) {
  const shell = createShell(config);
  const bot = createBotSignals({ isShell: shell.detectShellClient });
  return {
    config,
    shell,
    bridges: createBridges(config),
    speech: createNativeSpeech(config),
    bot,
    reportClientError: createClientErrorReporter({ endpoint: config.errors.endpoint, signals: bot, enabled: opts.reportEnabled })
  };
}

exports.ACCESS_PAUSED = ACCESS_PAUSED;
exports.APPLE_BILLED_MESSAGE = APPLE_BILLED_MESSAGE;
exports.DEMO_PAYMENTS_MESSAGE = DEMO_PAYMENTS_MESSAGE;
exports.EMAIL_PROVING_METHODS = EMAIL_PROVING_METHODS;
exports.ForeignPathError = ForeignPathError;
exports.MAX_REPORT_DETAILS = MAX_REPORT_DETAILS;
exports.MAX_REPORT_EXCERPT = MAX_REPORT_EXCERPT;
exports.NOT_INCLUDED = NOT_INCLUDED;
exports.PLAN_REQUIRED_EVENT = PLAN_REQUIRED_EVENT;
exports.PURCHASE_BLOCK_MESSAGE = PURCHASE_BLOCK_MESSAGE;
exports.PlatformConfigError = PlatformConfigError;
exports.REDACTED = REDACTED;
exports.REDACTED_COLUMNS = REDACTED_COLUMNS;
exports.REPORT_PROMISE = REPORT_PROMISE;
exports.REPORT_REASONS = REPORT_REASONS;
exports.REPORT_REVIEW_HOURS = REPORT_REVIEW_HOURS;
exports.SERVER_BOT_UA = SERVER_BOT_UA;
exports.SHELL_CHECKOUT_MESSAGE = SHELL_CHECKOUT_MESSAGE;
exports.SHELL_FORBIDDEN_WORDS = SHELL_FORBIDDEN_WORDS;
exports.UA_BOT = UA_BOT;
exports.appleBilledRefusal = appleBilledRefusal;
exports.assertOwnedPath = assertOwnedPath;
exports.authMethodsOf = authMethodsOf;
exports.bearerToken = bearerToken;
exports.canPost = canPost;
exports.canReport = canReport;
exports.canvasPersistence = canvasPersistence;
exports.checkDataCoverage = checkDataCoverage;
exports.chooseSpeechEngine = chooseSpeechEngine;
exports.cleanReportReason = cleanReportReason;
exports.cleanTranscript = cleanTranscript;
exports.clientIp = clientIp;
exports.clientReportLevel = clientReportLevel;
exports.clip = clip;
exports.createBotSignals = createBotSignals;
exports.createBridges = createBridges;
exports.createClientErrorReporter = createClientErrorReporter;
exports.createClientPlatform = createClientPlatform;
exports.createCronGuard = createCronGuard;
exports.createMemoryWindow = createMemoryWindow;
exports.createNativeSpeech = createNativeSpeech;
exports.createRateLimiter = createRateLimiter;
exports.createShell = createShell;
exports.createShellCopy = createShellCopy;
exports.definePlatform = definePlatform;
exports.demoPaymentsBlocked = demoPaymentsBlocked;
exports.escapeLikePattern = escapeLikePattern;
exports.getRateLimitKey = getRateLimitKey;
exports.isAllowedHost = isAllowedHost;
exports.isAndroidWebViewUA = isAndroidWebViewUA;
exports.isAppleWebViewUA = isAppleWebViewUA;
exports.isAuthorizedCron = isAuthorizedCron;
exports.isBotUserAgent = isBotUserAgent;
exports.isClientHangup = isClientHangup;
exports.isExternalUrl = isExternalUrl;
exports.isThrowawayDemo = isThrowawayDemo;
exports.moderationRecipients = moderationRecipients;
exports.ownsAllStoragePaths = ownsAllStoragePaths;
exports.ownsStoragePath = ownsStoragePath;
exports.planRank = planRank;
exports.postToApp = postToApp;
exports.preferServerRecognition = preferServerRecognition;
exports.publicBaseUrl = publicBaseUrl;
exports.publicUrl = publicUrl;
exports.rateLimitHeaders = rateLimitHeaders;
exports.rateLimitResponse = rateLimitResponse;
exports.readClientErrorBody = readClientErrorBody;
exports.redactRow = redactRow;
exports.reportEmail = reportEmail;
exports.reportExcerpt = reportExcerpt;
exports.requireCron = requireCron;
exports.resolveAuthedUser = resolveAuthedUser;
exports.routeOf = routeOf;
exports.safeNext = safeNext;
exports.seatActivation = seatActivation;
exports.sessionProvesEmail = sessionProvesEmail;
exports.shellAppRule = shellAppRule;
exports.shellCheckoutRefusal = shellCheckoutRefusal;
exports.shellNames = shellNames;
exports.shouldTranscribe = shouldTranscribe;
exports.threadState = threadState;
exports.timingSafeEqualString = timingSafeEqualString;
exports.trialNotification = trialNotification;
exports.upstashBackend = upstashBackend;
exports.upstashFromEnv = upstashFromEnv;
exports.validatePlatformConfig = validatePlatformConfig;
exports.visibleMessages = visibleMessages;
exports.webViewBridge = webViewBridge;
