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

exports.PlatformConfigError = PlatformConfigError;
exports.definePlatform = definePlatform;
exports.planRank = planRank;
exports.shellNames = shellNames;
exports.validatePlatformConfig = validatePlatformConfig;
