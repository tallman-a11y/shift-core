/**
 * defineShell: the one place a Shift iOS/Android app states what makes it THAT
 * product. Everything else in @allshift/shell reads the resolved config.
 *
 * Pure: no React Native imports, so the config can be built and validated in
 * node (vitest, @allshift/conformance) as well as in the app.
 *
 * The bridge names are DERIVED from one prefix, because every product already
 * follows the same pattern (RealShift "rs", AgentShift "as", FundShift "fs"):
 *   web → app   {type:"<p>:signout"} {type:"<p>:subscribe"} {type:"<p>:speech"} {type:"<p>:onboarded"}
 *   app → web   window.__<P>_IAP = true, window.__<P>_SPEECH = true, window.__<p>Speech(evt)
 *   in-app      DeviceEventEmitter "<p>:iap"
 */

/** The auth the shell needs, nothing more. `supabaseAuth()` (./auth) adapts a Supabase client. */
export type ShellAuth = {
  /** The signed-in user's access token, or null when signed out. */
  getAccessToken(): Promise<string | null>;
  /** The signed-in user's id (appAccountToken for StoreKit, web-session reuse), or null. */
  getUserId(): Promise<string | null>;
  /** Sign out on THIS device only (Supabase scope "local"): never revoke the user's other devices. */
  signOutLocal(): Promise<void>;
  /** Send a password-reset email. Optional: only the forgot-password screen uses it. */
  resetPassword?(email: string, redirectTo: string): Promise<{ error?: string | null }>;
};

export type ShellTheme = {
  /** Screen background (also the WebView's background, so no white flash). */
  bg: string;
  /** Card / sheet surface. */
  surface: string;
  border: string;
  /** Brand accent: buttons, links, spinners. */
  accent: string;
  /** Text drawn on the accent. */
  onAccent: string;
  text: string;
  textMuted: string;
  danger: string;
};

export const DEFAULT_THEME: ShellTheme = {
  bg: "#080c14",
  surface: "#0f1623",
  border: "rgba(255,255,255,0.08)",
  accent: "#0ea5b0",
  onAccent: "#04211d",
  text: "#f1f5f9",
  textMuted: "#94a3b8",
  danger: "#f87171",
};

/** One App Store subscription the app sells. */
export type ShellPlan = {
  /** App Store product id. Must match the web's verify list (conformance checks it). */
  sku: string;
  /** The plan the server sets when this product verifies ("pro", "solo", ...). */
  tier: string;
  interval: "month" | "year";
  /** Shown on the card. A plan name, never a price (prices come from StoreKit only). */
  name: string;
  blurb: string;
  /** Optional plan group (RealShift: "owner" | "contractor"). The subscribe screen shows one group. */
  group?: string;
};

export type PathMatcher = string | RegExp;

export type ShellIapInput = {
  /** POST { signedTransaction } → 2xx applies the plan. RealShift/FundShift "/api/billing/apple/verify", AgentShift "/api/iap/verify". */
  verifyPath: string;
  /** Optional GET → { plan, planLabel, apple, appleProductId, message }. AgentShift "/api/iap/status". */
  statusPath?: string;
  plans: ShellPlan[];
  /** plan id → label ("pro" → "Pro"). Every plan tier needs one. */
  planLabels: Record<string, string>;
  /** plan id → rank; a non-Apple account can only buy ABOVE what it has. Every plan tier needs one. */
  planRank: Record<string, number>;
  /** Subscribe screen title. Default "<Product> Plans". */
  title?: string;
  /**
   * Map a `<p>:subscribe` message to the native subscribe route. Default: the
   * message's `tier` (or `plan`) when it is one of the plan tiers → `/subscribe?tier=<t>`.
   */
  subscribeHref?: (msg: Record<string, unknown>) => string;
};

export type ShellOnboardingInput = {
  /** The web wizard's route. RealShift "/onboarding". */
  path: string;
  /** Where a finished wizard sends people (path only). Arriving on one AFTER the wizard showed = done. */
  destinations: string[];
  /** The bridge message the wizard posts when it saved. Default "<p>:onboarded". */
  message?: string;
  /** The `next` later re-mints ask for once onboarding is done. Default webSession.homePath. */
  doneNext?: string;
};

export type ShellConfigInput = {
  /** Outward product name ("RealShift"). Used in copy: errors, titles, purpose strings. */
  productName: string;
  /** Production web origin, https ("https://www.realshiftapp.com"). The canvas host and every /api call. */
  webBaseUrl: string;
  /**
   * The build-time override (EXPO_PUBLIC_API_URL or app.json extra.apiUrl). Guarded:
   * a release bundle NEVER trusts a localhost value (RealShift's "robotic voice" OTA).
   */
  apiUrlOverride?: string | null;
  /** UA token the web keys off for commerce-free rendering ("RealShiftApp"). The app version is appended. */
  shellUaToken: string;
  /** Header sent on every API call. Default "x-shift-shell" (value = Platform.OS). */
  shellHeader?: string;
  /** The web's shell cookie name ("rs_shell"), set by the web proxy from `?<shellParam>=1`. Recorded for conformance. */
  shellCookie: string;
  /** Query param that tells the web a browser sheet belongs to the shell. Default "shell". */
  shellParam?: string;
  /** Bridge prefix, 2–4 lowercase letters ("rs"). See the header comment. */
  bridgePrefix: string;
  /** app.json `scheme` ("realshift"). */
  deepLinkScheme: string;
  /** All user-facing contact. Family rule: support@allshiftai.com. */
  supportEmail: string;
  termsUrl: string;
  privacyUrl: string;
  theme?: Partial<ShellTheme>;
  /**
   * iPhone Duo: phones get the canvas too. Ship FALSE to the first App Review
   * (RealShift build 23 = 9f5e842 was approved with false; d730d0b flipped it by OTA after approval).
   */
  phoneDuo: boolean;
  /**
   * Hosts the canvas may navigate within (besides webBaseUrl's host, always included):
   * the www/apex twin, old domains that redirect, the Supabase project host. Everything
   * else leaves for the system browser.
   */
  appHosts: string[];
  webSession?: {
    /** POST { next } → { url } one-time sign-in link. Default "/api/mobile/web-session". */
    mintPath?: string;
    /** The canvas home. Default "/dashboard". */
    homePath?: string;
    /** Web pages that mean "the web session is gone" → re-mint. Default [/^\/login(\/|$)/]. */
    signedOutPaths?: PathMatcher[];
    /** Pages the one-time token sends people to ON PURPOSE (two-step verification): never re-mint there. Default [/^\/auth\/mfa(\/|$)/]. */
    mfaPaths?: PathMatcher[];
    /** Re-mints allowed per window before the error screen (FundShift: 2 a minute). */
    remintBudget?: { max: number; windowMs: number };
  };
  /**
   * Off-site links: "system" = Linking.openURL (RealShift's approved behaviour),
   * "sheet" = expo-web-browser sheet, our own pages get ?shell=1 (FundShift).
   */
  externalLinks?: "system" | "sheet";
  iap?: ShellIapInput;
  onboarding?: ShellOnboardingInput;
  routes?: {
    /** Native login route. Default "/(auth)/login". */
    login?: string;
    /** Native subscribe route. Default "/subscribe". */
    subscribe?: string;
  };
  paths?: {
    /** Default "/api/mobile/event". */
    telemetry?: string;
    /** Default "/api/mobile/push-token". FundShift "/api/push/register-expo". */
    pushToken?: string;
    /** Default "/api/account/delete". */
    accountDelete?: string;
    /** The reset-password email link target. Default `${apiUrl}/auth/callback?next=/update-password`. */
    resetRedirect?: string;
  };
  /** Also send `x-auth-token: <token>` (RealShift / AgentShift web read it). Default true. */
  sendXAuthToken?: boolean;
  speech?: {
    /** Never forward < 2-letter transcripts; a session that heard nothing ends "no-speech". Default true (FundShift). */
    silenceGuard?: boolean;
  };
  auth: ShellAuth;
};

export type ShellBridgeNames = {
  prefix: string;
  signout: string;
  subscribe: string;
  speech: string;
  onboarded: string;
  /** DeviceEventEmitter channel for IAP results. */
  iapEvent: string;
  /** window flag set before content loads when StoreKit is in the binary. */
  iapFlag: string;
  /** window flag set before content loads when the on-device recognizer is here. */
  speechFlag: string;
  /** window function the app calls with speech events. */
  speechCallback: string;
};

export type ShellIap = Required<Omit<ShellIapInput, "statusPath" | "subscribeHref">> & {
  statusPath: string | null;
  subscribeHref: (msg: Record<string, unknown>) => string;
};

export type ShellConfig = {
  readonly productName: string;
  readonly webBaseUrl: string;
  /** The resolved API / canvas origin (no trailing slash). */
  readonly apiUrl: string;
  readonly apiHost: string;
  readonly shellUaToken: string;
  readonly shellHeader: string;
  readonly shellCookie: string;
  readonly shellParam: string;
  readonly bridge: ShellBridgeNames;
  readonly deepLinkScheme: string;
  readonly supportEmail: string;
  readonly termsUrl: string;
  readonly privacyUrl: string;
  readonly theme: ShellTheme;
  readonly phoneDuo: boolean;
  /** webBaseUrl's host + apiHost + appHosts, de-duplicated. */
  readonly appHosts: ReadonlySet<string>;
  readonly webSession: {
    mintPath: string;
    homePath: string;
    signedOutPaths: PathMatcher[];
    mfaPaths: PathMatcher[];
    remintBudget: { max: number; windowMs: number };
  };
  readonly externalLinks: "system" | "sheet";
  readonly iap: ShellIap | null;
  readonly onboarding: (Required<ShellOnboardingInput>) | null;
  readonly routes: { login: string; subscribe: string };
  readonly paths: { telemetry: string; pushToken: string; accountDelete: string; resetRedirect: string };
  readonly sendXAuthToken: boolean;
  readonly speech: { silenceGuard: boolean };
  readonly auth: ShellAuth;
};

export class ShellConfigError extends Error {
  readonly problems: string[];
  constructor(problems: string[]) {
    super(`defineShell: ${problems.join("; ")}`);
    this.name = "ShellConfigError";
    this.problems = problems;
  }
}

const LOCAL_RE = /localhost|127\.0\.0\.1|0\.0\.0\.0|10\.0\.2\.2/;

/**
 * The API origin the app talks to. In a dev bundle the override (or localhost) wins;
 * in a release bundle a localhost override is ignored and prod is used — `eas update`
 * reads .env too, and RealShift once shipped a production OTA pointing at localhost
 * (source: AgentShift build2/mobile lib/api.ts, from RealShift).
 */
export function resolveApiUrl(prod: string, override: string | null | undefined, dev: boolean): string {
  const raw = override?.trim() || null;
  const strip = (u: string) => u.replace(/\/+$/, "");
  if (dev) return strip(raw ?? prod);
  if (!raw || LOCAL_RE.test(raw)) return strip(prod);
  return strip(raw);
}

/** Derive every bridge name from the prefix (see the header comment). */
export function bridgeNames(prefix: string): ShellBridgeNames {
  const P = prefix.toUpperCase();
  return {
    prefix,
    signout: `${prefix}:signout`,
    subscribe: `${prefix}:subscribe`,
    speech: `${prefix}:speech`,
    onboarded: `${prefix}:onboarded`,
    iapEvent: `${prefix}:iap`,
    iapFlag: `__${P}_IAP`,
    speechFlag: `__${P}_SPEECH`,
    speechCallback: `__${prefix}Speech`,
  };
}

function hostOf(url: string): string | null {
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}

function isHttps(url: string): boolean {
  try {
    return new URL(url).protocol === "https:";
  } catch {
    return false;
  }
}

declare const __DEV__: boolean | undefined;
function isDevBundle(): boolean {
  return typeof __DEV__ !== "undefined" && !!__DEV__;
}

/** Validate and resolve. Throws ShellConfigError listing EVERY problem at once. */
export function defineShell(input: ShellConfigInput, opts: { dev?: boolean } = {}): ShellConfig {
  const problems: string[] = [];
  const need = (ok: unknown, msg: string) => { if (!ok) problems.push(msg); };

  need(input.productName?.trim(), "productName is required");
  need(isHttps(input.webBaseUrl), "webBaseUrl must be an https URL");
  need(/^[A-Za-z][A-Za-z0-9]*$/.test(input.shellUaToken ?? ""), "shellUaToken must be one word, letters and digits (\"RealShiftApp\")");
  need(/^[a-z]{2,4}$/.test(input.bridgePrefix ?? ""), "bridgePrefix must be 2-4 lowercase letters (\"rs\")");
  need(/^[a-z][a-z0-9+.-]*$/.test(input.deepLinkScheme ?? ""), "deepLinkScheme must be a URL scheme (\"realshift\")");
  need(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(input.supportEmail ?? ""), "supportEmail must be an email address");
  need(isHttps(input.termsUrl), "termsUrl must be an https URL (App Review 3.1.2 / 5.1.1)");
  need(isHttps(input.privacyUrl), "privacyUrl must be an https URL (App Review 5.1.1(i))");
  need(input.shellCookie?.trim(), "shellCookie is required (the web's shell cookie name)");
  need(typeof input.phoneDuo === "boolean", "phoneDuo must be true or false");
  need(Array.isArray(input.appHosts), "appHosts must be a list of hosts");
  for (const h of input.appHosts ?? []) need(/^[a-z0-9.-]+(:\d+)?$/i.test(h) && !h.includes("/"), `appHosts: "${h}" is not a bare host`);
  need(input.auth && typeof input.auth.getAccessToken === "function" && typeof input.auth.getUserId === "function" && typeof input.auth.signOutLocal === "function",
    "auth must provide getAccessToken, getUserId and signOutLocal (use supabaseAuth(supabase))");

  const iapIn = input.iap;
  if (iapIn) {
    need(iapIn.verifyPath?.startsWith("/"), "iap.verifyPath must be an /api path");
    need(Array.isArray(iapIn.plans) && iapIn.plans.length > 0, "iap.plans must list at least one plan");
    const skus = new Set<string>();
    for (const p of iapIn.plans ?? []) {
      need(/^[a-z0-9]+(\.[a-z0-9_-]+)+$/i.test(p.sku), `iap.plans: "${p.sku}" is not an App Store product id`);
      need(!skus.has(p.sku), `iap.plans: duplicate product id "${p.sku}"`);
      skus.add(p.sku);
      need(p.interval === "month" || p.interval === "year", `iap.plans: "${p.sku}" interval must be month or year`);
      need(iapIn.planLabels?.[p.tier], `iap.planLabels is missing "${p.tier}"`);
      need(typeof iapIn.planRank?.[p.tier] === "number", `iap.planRank is missing "${p.tier}"`);
      need(!/\$|€|£|\d+\s*\/\s*(mo|month|yr|year)/i.test(`${p.name} ${p.blurb}`), `iap.plans: "${p.sku}" names a price; prices come from StoreKit only`);
    }
  }
  if (input.onboarding) {
    need(input.onboarding.path?.startsWith("/"), "onboarding.path must be a path");
    need(Array.isArray(input.onboarding.destinations) && input.onboarding.destinations.length > 0, "onboarding.destinations must list at least one path");
  }
  if (problems.length) throw new ShellConfigError(problems);

  const apiUrl = resolveApiUrl(input.webBaseUrl, input.apiUrlOverride, opts.dev ?? isDevBundle());
  const apiHost = hostOf(apiUrl) ?? "";
  const baseHost = hostOf(input.webBaseUrl) ?? "";
  const bridge = bridgeNames(input.bridgePrefix);
  const ws = input.webSession ?? {};
  const homePath = ws.homePath ?? "/dashboard";
  const routes = { login: input.routes?.login ?? "/(auth)/login", subscribe: input.routes?.subscribe ?? "/subscribe" };

  let iap: ShellIap | null = null;
  if (iapIn) {
    const tiers = new Set(iapIn.plans.map((p) => p.tier));
    iap = {
      verifyPath: iapIn.verifyPath,
      statusPath: iapIn.statusPath ?? null,
      plans: iapIn.plans.map((p) => ({ ...p })),
      planLabels: { ...iapIn.planLabels },
      planRank: { ...iapIn.planRank },
      title: iapIn.title ?? `${input.productName} Plans`,
      subscribeHref: iapIn.subscribeHref ?? ((msg) => {
        const raw = typeof msg.tier === "string" ? msg.tier : typeof msg.plan === "string" ? msg.plan : null;
        return raw && tiers.has(raw) ? `${routes.subscribe}?tier=${encodeURIComponent(raw)}` : routes.subscribe;
      }),
    };
  }

  return Object.freeze({
    productName: input.productName.trim(),
    webBaseUrl: input.webBaseUrl.replace(/\/+$/, ""),
    apiUrl,
    apiHost,
    shellUaToken: input.shellUaToken,
    shellHeader: (input.shellHeader ?? "x-shift-shell").toLowerCase(),
    shellCookie: input.shellCookie,
    shellParam: input.shellParam ?? "shell",
    bridge,
    deepLinkScheme: input.deepLinkScheme,
    supportEmail: input.supportEmail,
    termsUrl: input.termsUrl,
    privacyUrl: input.privacyUrl,
    theme: { ...DEFAULT_THEME, ...(input.theme ?? {}) },
    phoneDuo: input.phoneDuo,
    appHosts: new Set([baseHost, apiHost, ...input.appHosts].filter(Boolean)),
    webSession: {
      mintPath: ws.mintPath ?? "/api/mobile/web-session",
      homePath,
      signedOutPaths: ws.signedOutPaths ?? [/^\/login(\/|$)/],
      mfaPaths: ws.mfaPaths ?? [/^\/auth\/mfa(\/|$)/],
      remintBudget: ws.remintBudget ?? { max: 2, windowMs: 60_000 },
    },
    externalLinks: input.externalLinks ?? "system",
    iap,
    onboarding: input.onboarding
      ? {
          path: input.onboarding.path,
          destinations: [...input.onboarding.destinations],
          message: input.onboarding.message ?? bridge.onboarded,
          doneNext: input.onboarding.doneNext ?? homePath,
        }
      : null,
    routes,
    paths: {
      telemetry: input.paths?.telemetry ?? "/api/mobile/event",
      pushToken: input.paths?.pushToken ?? "/api/mobile/push-token",
      accountDelete: input.paths?.accountDelete ?? "/api/account/delete",
      resetRedirect: input.paths?.resetRedirect ?? `${apiUrl}/auth/callback?next=${encodeURIComponent("/update-password")}`,
    },
    sendXAuthToken: input.sendXAuthToken ?? true,
    speech: { silenceGuard: input.speech?.silenceGuard ?? true },
    auth: input.auth,
  });
}

/** The WebView's applicationNameForUserAgent: "<Token>/<app version>" (RealShift canvas.tsx). */
export function shellUserAgent(shell: Pick<ShellConfig, "shellUaToken">, appVersion: string | null | undefined): string {
  return `${shell.shellUaToken}/${appVersion?.trim() || "1.0"}`;
}
