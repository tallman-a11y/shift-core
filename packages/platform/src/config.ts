/**
 * definePlatform — the ONE place a product states what differs between Shift products.
 *
 * Every other module in @allshift/platform is the same code for RealShift, AgentShift,
 * FundShift (and later GroundShift); the differences that used to be hard-coded into
 * each product's copy (UA token, cookie, bridge message prefix, bundle id, product ids,
 * plan ladder, support inbox, hosts) live here. The config is validated when it is
 * built, so a typo fails at startup (and in @allshift/conformance) instead of silently
 * turning the shell detection or the IAP grant off in production.
 *
 * Pure: no I/O, no Node or browser APIs. Safe in client bundles.
 */

export type AppleInterval = "month" | "year";

/** One App Store Connect product id → what it grants. */
export interface AppleProductConfig {
  /** The plan key the product grants (must be in plans.order). */
  plan: string;
  interval?: AppleInterval;
  /**
   * Which account kind holds it, for products with more than one billable profile
   * (RealShift: "owner" | "contractor"). Defaults to "account".
   */
  kind?: string;
}

export type StripeConflictPolicy =
  /** AgentShift: an active Apple purchase on a Stripe-billed account is refused (409; ask Apple for a refund). Never double-bills. */
  | "refuse"
  /** FundShift fix/iap: raise the plan when Apple's tier is higher, otherwise keep Stripe's. */
  | "raise-only";

export interface PlatformConfigInput {
  product: {
    /** Display name, e.g. "RealShift". Used in copy ("…a different RealShift account"). */
    name: string;
    /** Lower-case slug, e.g. "realshift". Used for storage keys and the rate-limit namespace. */
    slug: string;
  };
  shell: {
    /** Appended by the native app to the WebView UA, e.g. "RealShiftApp" (sent as "RealShiftApp/<ver>"). */
    uaToken: string;
    /** Cookie the proxy sets for ?shell=1 pages, e.g. "rs_shell". */
    cookie: string;
    /** Header the native app sends on every API call. Default "x-shift-shell". */
    header?: string;
    /** <html> attribute the pre-hydration stamp sets. Default "data-shell" (FundShift: "data-native-shell"). */
    attr?: string;
    /**
     * Bridge prefix (2–4 lower-case letters): "rs" → messages "rs:subscribe" / "rs:signout" /
     * "rs:speech", window flags __RS_IAP / __RS_SPEECH, speech callback window.__rsSpeech.
     */
    bridgePrefix: string;
  };
  hosts: {
    /** Production host, no scheme: "realshiftapp.com". */
    canonical: string;
    /** Every other host the product may build public links for or redirect to ("www.realshiftapp.com"). */
    allowed?: string[];
    /** Host suffixes allowed for previews, e.g. ["-tallman-a11y.vercel.app"]. Empty by default. */
    previewSuffixes?: string[];
  };
  /** The user-facing contact. The family rule is support@allshiftai.com (conformance checks it). */
  supportEmail: string;
  /** The plan ladder, lowest first, and the plan an ended subscription falls back to. */
  plans?: {
    order: string[];
    baseline: string;
  };
  apple?: {
    /** iOS bundle id, e.g. "com.allmanshift.realshift". */
    bundleId: string;
    /** App Store Connect product id → grant. Ids must start with `${bundleId}.`. */
    products: Record<string, AppleProductConfig>;
    /** Default "refuse" (never double-bill). */
    onStripeBilled?: StripeConflictPolicy;
  };
  rateLimit?: {
    /** Named budgets (FundShift style). checkNamed("shift") uses these. */
    limits?: Record<string, { limit: number; windowMs: number }>;
    /** Applied to a name that is not in `limits`, so a typo never disables limiting. */
    defaultLimit?: { limit: number; windowMs: number };
  };
  errors?: {
    /** Client error ingest route. Default "/api/observability/report". */
    endpoint?: string;
  };
}

export interface ShellNames {
  uaToken: string;
  cookie: string;
  header: string;
  attr: string;
  bridgePrefix: string;
  /** "rs:subscribe" */
  iapMessage: string;
  /** "rs:signout" */
  signOutMessage: string;
  /** "rs:speech" */
  speechMessage: string;
  /** "__RS_IAP" */
  iapFlag: string;
  /** "__RS_SPEECH" */
  speechFlag: string;
  /** "__rsSpeech" */
  speechCallback: string;
}

export interface PlatformConfig {
  readonly product: Readonly<{ name: string; slug: string }>;
  readonly shell: Readonly<ShellNames>;
  readonly hosts: Readonly<{ canonical: string; allowed: readonly string[]; previewSuffixes: readonly string[] }>;
  readonly supportEmail: string;
  readonly plans: Readonly<{ order: readonly string[]; baseline: string }> | null;
  readonly apple: Readonly<{
    bundleId: string;
    products: Readonly<Record<string, Readonly<Required<AppleProductConfig>>>>;
    onStripeBilled: StripeConflictPolicy;
  }> | null;
  readonly rateLimit: Readonly<{
    limits: Readonly<Record<string, Readonly<{ limit: number; windowMs: number }>>>;
    defaultLimit: Readonly<{ limit: number; windowMs: number }>;
  }>;
  readonly errors: Readonly<{ endpoint: string }>;
  /** Marker so helpers can tell a validated config from a raw object. */
  readonly __platform: true;
}

export class PlatformConfigError extends Error {
  readonly problems: string[];
  constructor(problems: string[]) {
    super(`definePlatform: invalid config\n  - ${problems.join("\n  - ")}`);
    this.name = "PlatformConfigError";
    this.problems = problems;
  }
}

const HOST_RE = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const BUNDLE_RE = /^[a-z][a-z0-9]*(?:\.[a-z0-9][a-z0-9-]*)+$/i;

/** Every problem with a raw config, or [] when it is valid. Pure; conformance reuses it. */
export function validatePlatformConfig(input: unknown): string[] {
  const p: string[] = [];
  const c = (input ?? {}) as Partial<PlatformConfigInput>;
  const str = (v: unknown) => typeof v === "string" && v.trim() !== "";

  if (!c.product || !str(c.product.name)) p.push("product.name is required (e.g. \"RealShift\")");
  if (!c.product || !str(c.product.slug) || !/^[a-z][a-z0-9-]*$/.test(c.product.slug)) {
    p.push("product.slug must be lower-case letters/digits/dashes (e.g. \"realshift\")");
  }

  const s = c.shell;
  if (!s) p.push("shell is required (uaToken, cookie, bridgePrefix)");
  else {
    if (!str(s.uaToken) || !/^[A-Za-z][A-Za-z0-9]*App$/.test(s.uaToken)) {
      p.push(`shell.uaToken must be one word ending in "App" with no "/" or version (got ${JSON.stringify(s.uaToken)}); the native app appends "<token>/<ver>"`);
    }
    if (!str(s.cookie) || !/^[a-z][a-z0-9_]*$/.test(s.cookie)) p.push(`shell.cookie must be a lower-case cookie name like "rs_shell" (got ${JSON.stringify(s.cookie)})`);
    if (s.header !== undefined && (!str(s.header) || !/^[a-z][a-z0-9-]*$/.test(s.header))) {
      p.push(`shell.header must be a lower-case header name (got ${JSON.stringify(s.header)})`);
    }
    if (s.attr !== undefined && (!str(s.attr) || !/^data-[a-z][a-z0-9-]*$/.test(s.attr))) {
      p.push(`shell.attr must be a data-* attribute (got ${JSON.stringify(s.attr)})`);
    }
    if (!str(s.bridgePrefix) || !/^[a-z]{2,4}$/.test(s.bridgePrefix)) {
      p.push(`shell.bridgePrefix must be 2-4 lower-case letters like "rs" (got ${JSON.stringify(s.bridgePrefix)})`);
    }
  }

  const h = c.hosts;
  if (!h || !str(h.canonical)) p.push("hosts.canonical is required (e.g. \"realshiftapp.com\")");
  else {
    for (const host of [h.canonical, ...(h.allowed ?? [])]) {
      if (typeof host !== "string" || !HOST_RE.test(host)) p.push(`hosts: ${JSON.stringify(host)} is not a bare lower-case host name (no scheme, port or path)`);
    }
    for (const suf of h.previewSuffixes ?? []) {
      if (typeof suf !== "string" || !/^[-.][a-z0-9.-]+\.[a-z]{2,63}$/.test(suf)) {
        p.push(`hosts.previewSuffixes: ${JSON.stringify(suf)} must start with "-" or "." and end in a domain (e.g. "-team.vercel.app")`);
      }
    }
  }

  if (!str(c.supportEmail) || !EMAIL_RE.test(c.supportEmail!)) p.push("supportEmail must be an email address");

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
      if (prod?.interval !== undefined && prod.interval !== "month" && prod.interval !== "year") p.push(`apple.products["${id}"].interval must be "month" or "year"`);
    }
    if (a.onStripeBilled !== undefined && a.onStripeBilled !== "refuse" && a.onStripeBilled !== "raise-only") p.push("apple.onStripeBilled must be \"refuse\" or \"raise-only\"");
  }

  const rl = c.rateLimit;
  const budget = (v: unknown) => !!v && typeof v === "object" && Number.isInteger((v as { limit: number }).limit) && (v as { limit: number }).limit > 0 && Number.isFinite((v as { windowMs: number }).windowMs) && (v as { windowMs: number }).windowMs > 0;
  if (rl?.limits) for (const [k, v] of Object.entries(rl.limits)) if (!budget(v)) p.push(`rateLimit.limits["${k}"] needs a positive integer limit and a positive windowMs`);
  if (rl?.defaultLimit && !budget(rl.defaultLimit)) p.push("rateLimit.defaultLimit needs a positive integer limit and a positive windowMs");

  if (c.errors?.endpoint !== undefined && (!str(c.errors.endpoint) || !c.errors.endpoint.startsWith("/"))) p.push("errors.endpoint must be a same-origin path starting with \"/\"");
  return p;
}

function deepFreeze<T>(o: T): T {
  if (o && typeof o === "object" && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o as Record<string, unknown>)) deepFreeze(v);
  }
  return o;
}

/** The derived bridge/flag names for a prefix ("rs" → rs:subscribe, __RS_IAP, __rsSpeech …). */
export function shellNames(s: PlatformConfigInput["shell"]): ShellNames {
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
    speechCallback: `__${pre}Speech`,
  };
}

/** Validate and freeze a product's platform config. Throws PlatformConfigError listing every problem. */
export function definePlatform(input: PlatformConfigInput): PlatformConfig {
  const problems = validatePlatformConfig(input);
  if (problems.length) throw new PlatformConfigError(problems);
  const a = input.apple;
  const cfg: PlatformConfig = {
    product: { name: input.product.name, slug: input.product.slug },
    shell: shellNames(input.shell),
    hosts: {
      canonical: input.hosts.canonical,
      allowed: Array.from(new Set([input.hosts.canonical, ...(input.hosts.allowed ?? [])])),
      previewSuffixes: [...(input.hosts.previewSuffixes ?? [])],
    },
    supportEmail: input.supportEmail.trim().toLowerCase(),
    plans: input.plans ? { order: [...input.plans.order], baseline: input.plans.baseline } : null,
    apple: a
      ? {
          bundleId: a.bundleId,
          products: Object.fromEntries(
            Object.entries(a.products).map(([id, prod]) => [id, { plan: prod.plan, interval: prod.interval ?? "month", kind: prod.kind ?? "account" }]),
          ),
          onStripeBilled: a.onStripeBilled ?? "refuse",
        }
      : null,
    rateLimit: {
      limits: { ...(input.rateLimit?.limits ?? {}) },
      defaultLimit: input.rateLimit?.defaultLimit ?? { limit: 30, windowMs: 60 * 60 * 1000 },
    },
    errors: { endpoint: input.errors?.endpoint ?? "/api/observability/report" },
    __platform: true,
  };
  return deepFreeze(cfg);
}

/** Rank of a plan on the ladder (-1 when unknown: an unknown plan never outranks a grant). */
export function planRank(config: Pick<PlatformConfig, "plans">, plan: string | null | undefined): number {
  if (!plan || !config.plans) return -1;
  return config.plans.order.indexOf(plan);
}
