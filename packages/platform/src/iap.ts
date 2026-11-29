/**
 * Apple In-App Purchase (App Review Guideline 3.1.1) — server only (node:crypto).
 *
 * Sources, most advanced of each part:
 *   - verifyAppleJws: FundShift fix/iap lib/appleIap.ts (c5f4cc94) = AgentShift
 *     src/lib/apple-iap.ts — RealShift's verifier (approved 11/24) hardened against
 *     unreadable headers / chains / payloads and non-string input.
 *   - The grant decision: AgentShift origin/build2/backend src/lib/apple-iap.ts (e78e32b)
 *     decideApply — demo refused; an active purchase on a Stripe-billed
 *     account is refused (never double-bill); a hand-set plan at or above the product
 *     is recorded only; an END lowers only a plan Apple set and never one a live Stripe
 *     subscription pays for. Plus FundShift's founder rule (never touched) and its
 *     stale-replay rule (an older period of the same subscription never overrides the
 *     newer state unless Apple revoked it), and a seat rule (a team/org seat at or
 *     above the product is never "replaced" by an Apple grant).
 *   - Ownership: all three agree — the account already linked to the original
 *     transaction wins, then StoreKit's appAccountToken, then the signed-in caller; a
 *     subscription can never be claimed by a second account (409).
 *   - Sandbox / TestFlight: RealShift's APPROVED rule (apps/web/lib/appleIap.ts and
 *     api/billing/apple/notifications, approved 11/24). A test purchase is applied for
 *     ANY account — App Review buys in the sandbox, often on an account it just made,
 *     and refusing it is the 2.1(b) "error when we tapped Subscribe" rejection
 *     (RealShift 11/16). A Sandbox DID_RENEW is never re-applied (RealShift 11/08); a
 *     Sandbox EXPIRED / REFUND always applies, so a TestFlight plan lapses with the
 *     sandbox subscription. (platform-0.1 briefly refused test grants to unflagged
 *     accounts; that was reverted 2026-11-28.)
 *   - Notifications: AgentShift planNotification and its
 *     notificationUUID idempotency; FundShift's handling of REFUND_REVERSED and
 *     DID_CHANGE_RENEWAL_PREF (applied, so a reversed refund restores access and an
 *     upgrade lands even when the app never posts it) and of another app's bundle (200).
 *
 * Persistence is injected (AppleIapStore): products keep their own tables and column
 * names. The decision functions are pure.
 */
import { X509Certificate, verify as cryptoVerify } from "node:crypto";
import type { PlatformConfig } from "./config";
import { planRank } from "./config";

// Apple Root CA - G3 (https://www.apple.com/certificateauthority/AppleRootCA-G3.cer)
export const APPLE_ROOT_G3_SHA256 =
  "63:34:3A:BF:B8:9A:6A:03:EB:B5:7E:9B:3F:5F:A7:BE:7C:4F:5C:75:6F:30:17:B3:A8:C4:88:C3:65:3E:91:79";
// Marker OIDs Apple puts on the App Store receipt-signing leaf and the WWDR intermediate.
const OID_LEAF = Buffer.from("060a2a864886f76364060b01", "hex"); // 1.2.840.113635.100.6.11.1
const OID_INTERMEDIATE = Buffer.from("060a2a864886f76364060201", "hex"); // 1.2.840.113635.100.6.2.1

export class AppleJwsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AppleJwsError";
  }
}

/**
 * Verify an Apple-signed JWS (StoreKit 2 transaction, renewal info, or an App Store
 * Server Notification v2) and return its payload. The x5c header carries leaf → Apple
 * WWDR intermediate → Apple Root CA G3; the chain is checked against the PINNED root
 * fingerprint, Apple's marker OIDs, the validity window at signedDate, and the ES256
 * signature. Throws AppleJwsError when it isn't Apple's. `rootSha256` is for tests only.
 */
export function verifyAppleJws<T = Record<string, unknown>>(jws: unknown, opts: { rootSha256?: string } = {}): T {
  if (typeof jws !== "string") throw new AppleJwsError("not a JWS");
  const parts = jws.split(".");
  if (parts.length !== 3) throw new AppleJwsError("not a JWS");
  const [h, p, s] = parts;
  let header: { alg?: string; x5c?: string[] };
  try {
    header = JSON.parse(Buffer.from(h, "base64url").toString("utf8"));
  } catch {
    throw new AppleJwsError("unreadable JWS header");
  }
  if (!header || header.alg !== "ES256" || !Array.isArray(header.x5c) || header.x5c.length !== 3) {
    throw new AppleJwsError("unexpected JWS header");
  }
  let leaf: X509Certificate, inter: X509Certificate, root: X509Certificate;
  try {
    [leaf, inter, root] = header.x5c.map((b64) => new X509Certificate(Buffer.from(b64, "base64")));
  } catch {
    throw new AppleJwsError("unreadable certificate chain");
  }
  if (root.fingerprint256 !== (opts.rootSha256 ?? APPLE_ROOT_G3_SHA256)) throw new AppleJwsError("root is not Apple Root CA G3");
  if (!root.verify(root.publicKey) || !inter.verify(root.publicKey) || !leaf.verify(inter.publicKey)) {
    throw new AppleJwsError("certificate chain does not verify");
  }
  if (!leaf.raw.includes(OID_LEAF) || !inter.raw.includes(OID_INTERMEDIATE)) {
    throw new AppleJwsError("certificates lack Apple's App Store markers");
  }
  let payload: T & { signedDate?: number };
  try {
    payload = JSON.parse(Buffer.from(p, "base64url").toString("utf8"));
  } catch {
    throw new AppleJwsError("unreadable JWS payload");
  }
  if (!payload || typeof payload !== "object") throw new AppleJwsError("unreadable JWS payload");
  // Certificates must have been valid when Apple signed (Apple's own verifier uses signedDate).
  const at = typeof payload.signedDate === "number" ? payload.signedDate : Date.now();
  for (const c of [leaf, inter]) {
    if (at < Date.parse(c.validFrom) || at > Date.parse(c.validTo)) throw new AppleJwsError("certificate expired");
  }
  const ok = cryptoVerify("sha256", Buffer.from(`${h}.${p}`), { key: leaf.publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(s, "base64url"));
  if (!ok) throw new AppleJwsError("bad signature");
  return payload;
}

export type AppleEnvironment = "Production" | "Sandbox" | "Xcode" | "LocalTesting";

/** The fields of a JWSTransactionDecodedPayload the family uses. */
export interface AppleTransaction {
  transactionId: string;
  originalTransactionId: string;
  bundleId: string;
  productId: string;
  expiresDate?: number;
  revocationDate?: number;
  appAccountToken?: string;
  environment?: AppleEnvironment;
  /** "PURCHASE" | "RENEWAL" (iOS 17+). */
  transactionReason?: string;
  type?: string;
  signedDate?: number;
}

/** The fields of a JWSRenewalInfoDecodedPayload the family uses. */
export interface AppleRenewalInfo {
  originalTransactionId: string;
  autoRenewProductId?: string;
  autoRenewStatus?: 0 | 1;
  expirationIntent?: number;
  gracePeriodExpiresDate?: number;
  isInBillingRetryPeriod?: boolean;
  environment?: AppleEnvironment;
}

/** The decoded App Store Server Notification v2 envelope. */
export interface AppleNotification {
  notificationType: string;
  subtype?: string;
  notificationUUID: string;
  signedDate?: number;
  data?: {
    environment?: string;
    bundleId?: string;
    signedTransactionInfo?: string;
    signedRenewalInfo?: string;
  };
}

/** Not a real-money App Store purchase: TestFlight, sandbox testers, Xcode, StoreKit testing. */
export function isTestEnvironment(environment: string | null | undefined): boolean {
  return environment === "Sandbox" || environment === "Xcode" || environment === "LocalTesting";
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** StoreKit's appAccountToken is the account id the app passed at purchase (lower-cased), or null. */
export function tokenAccountId(tx: Pick<AppleTransaction, "appAccountToken">): string | null {
  return typeof tx.appAccountToken === "string" && UUID_RE.test(tx.appAccountToken) ? tx.appAccountToken.toLowerCase() : null;
}

/** The transaction is over: expired, revoked or refunded. */
export function transactionEnded(tx: Pick<AppleTransaction, "expiresDate" | "revocationDate">, now = Date.now()): boolean {
  return !!tx.revocationDate || (!!tx.expiresDate && tx.expiresDate < now);
}

/** A comma-separated env list of review/test account emails or ids (FundShift's APPLE_IAP_REVIEW_ACCOUNTS). */
export function isFlaggedReviewAccount(user: { id?: string | null; email?: string | null }, list: string | null | undefined): boolean {
  const flagged = (list ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (!flagged.length) return false;
  return (!!user.id && flagged.includes(user.id.toLowerCase())) || (!!user.email && flagged.includes(user.email.trim().toLowerCase()));
}

// ── Ownership (pure) ────────────────────────────────────────────────────────

export type OwnerDecision = { ok: true; accountId: string } | { ok: false; status: 404 | 409; error: string };

/**
 * Who this subscription belongs to: the account already linked to the original
 * transaction, else StoreKit's appAccountToken, else the signed-in caller. When a
 * caller is signed in and the subscription is someone else's → 409. Never re-bound.
 */
export function resolveSubscriptionOwner(
  input: { linkedAccountId: string | null; tokenAccountId: string | null; userId: string | null },
  productName = "Shift",
): OwnerDecision {
  const owner = input.linkedAccountId ?? input.tokenAccountId ?? input.userId;
  if (!owner) return { ok: false, status: 404, error: `No ${productName} account for this subscription.` };
  if (input.userId && owner !== input.userId) {
    return { ok: false, status: 409, error: `This App Store subscription belongs to a different ${productName} account.` };
  }
  return { ok: true, accountId: owner };
}

// ── Who may buy in the app (pure) ───────────────────────────────────────────

/** Everything the decisions read about an account. Products map their columns into this. */
export interface AppleAccountState {
  /** Current plan key (null = none / legacy row). */
  plan: string | null;
  /** "active" | "trialing" | "past_due" | "canceled" … ("canceled" makes a plan not live). */
  planStatus?: string | null;
  /** Who set the plan: "apple" | "stripe" | "org" | "founder" | "manual" | null. */
  billingSource?: string | null;
  /** A Stripe subscription is billing this account right now. */
  stripeActive?: boolean;
  isDemo?: boolean;
  isFounder?: boolean;
  /**
   * @deprecated Not read by any decision: a test-environment purchase is applied for
   * every account (RealShift parity). Kept so existing stores still type-check.
   */
  reviewAccount?: boolean;
  /** The plan a team / brokerage / org seat confers, if any. */
  seatPlan?: string | null;
  appleOriginalTransactionId?: string | null;
  /** ISO string or ms of the stored Apple expiry. */
  appleExpiresAt?: string | number | null;
}

export type PurchaseBlock = "demo" | "founder" | "external" | "seat" | "managed";

type Cfg = Pick<PlatformConfig, "plans" | "apple" | "product">;

function baseline(config: Cfg): string {
  return config.plans?.baseline ?? "trial";
}

/** A plan someone is paying for or was given (not the baseline, not canceled). */
function livePlan(config: Cfg, a: AppleAccountState): boolean {
  return !!a.plan && a.plan !== baseline(config) && a.plan !== "trial" && a.planStatus !== "canceled";
}

/** Stripe is billing a live plan right now (the web checkout owns it). */
export function isStripeBilled(config: Cfg, a: AppleAccountState): boolean {
  return a.billingSource !== "apple" && !!a.stripeActive && livePlan(config, a);
}

function isManualPlan(config: Cfg, a: AppleAccountState): boolean {
  return a.billingSource !== "apple" && !a.stripeActive && livePlan(config, a);
}

/**
 * Why this account must not buy an App Store subscription, or null when it may
 * (AgentShift purchaseBlock). Never double-bill: a Stripe plan, a seat, or a hand-set
 * plan is paid for elsewhere and is never sold a second time in the app.
 */
export function purchaseBlock(config: Cfg, a: AppleAccountState): PurchaseBlock | null {
  if (a.isDemo) return "demo";
  if (a.isFounder || a.billingSource === "founder") return "founder";
  if (isStripeBilled(config, a)) return "external";
  if (a.seatPlan) return "seat";
  if (isManualPlan(config, a)) return "managed";
  return null;
}

// ── The grant decision (pure) ───────────────────────────────────────────────

export type AppleDecision =
  | { kind: "refuse"; status: number; error: string }
  /** Record the Apple ids only; the plan is not Apple's to change. */
  | { kind: "record"; reason: "founder" | "stale" | "not-apple" | "stripe" | "higher-plan" | "seat" }
  | { kind: "grant"; plan: string; planStatus: "active" | "past_due" }
  /** The Apple-set plan ended: back to the baseline plan. */
  | { kind: "end"; plan: string };

export interface DecideInput {
  product: { plan: string; kind?: string };
  /** False for expired / refunded / revoked, or a downgrade notification. */
  active: boolean;
  pastDue?: boolean;
  /** Informational only: a Sandbox / TestFlight purchase decides exactly like a production one. */
  environment?: string | null;
  tx?: Pick<AppleTransaction, "originalTransactionId" | "expiresDate" | "revocationDate">;
}

/**
 * What a verified, owned transaction does to the account. The grant NEVER lowers a
 * Stripe, seat, founder or hand-set tier, and an end only ever lowers a plan Apple set.
 * A test-environment (Sandbox / TestFlight / Xcode) purchase is decided exactly like a
 * production one, for any account (RealShift's approved rule).
 */
export function decideAppleGrant(config: Cfg, a: AppleAccountState, input: DecideInput): AppleDecision {
  const name = config.product.name;
  if (a.isDemo) return { kind: "refuse", status: 409, error: "The sample account can’t hold an App Store subscription." };
  if (a.isFounder || a.billingSource === "founder") return { kind: "record", reason: "founder" };

  // A replayed older period of the same subscription never overrides the newer state.
  const tx = input.tx;
  if (tx && !tx.revocationDate && a.appleOriginalTransactionId && a.appleOriginalTransactionId === tx.originalTransactionId && a.appleExpiresAt != null && typeof tx.expiresDate === "number") {
    const stored = typeof a.appleExpiresAt === "number" ? a.appleExpiresAt : Date.parse(a.appleExpiresAt);
    if (Number.isFinite(stored) && tx.expiresDate < stored) return { kind: "record", reason: "stale" };
  }

  if (!input.active) {
    if (a.billingSource !== "apple") return { kind: "record", reason: "not-apple" };
    // A Stripe subscription bought on the web after the Apple one owns the plan now.
    if (a.stripeActive && livePlan(config, a)) return { kind: "record", reason: "stripe" };
    return { kind: "end", plan: baseline(config) };
  }

  const rank = (p: string | null | undefined) => planRank(config, p);
  if (isStripeBilled(config, a)) {
    const policy = config.apple?.onStripeBilled ?? "refuse";
    if (policy === "refuse") {
      return {
        kind: "refuse",
        status: 409,
        error: `Your ${name} account is billed outside the app, so this App Store purchase wasn’t applied. You can ask Apple for a refund in your App Store purchase history.`,
      };
    }
    // raise-only (FundShift): keep a Stripe plan at or above the product; a higher Apple tier falls through to the grant.
    if (rank(input.product.plan) <= rank(a.plan)) return { kind: "record", reason: "higher-plan" };
  }
  if (a.seatPlan && rank(a.seatPlan) >= rank(input.product.plan)) return { kind: "record", reason: "seat" };
  if (isManualPlan(config, a) && rank(a.plan) >= rank(input.product.plan)) return { kind: "record", reason: "higher-plan" };
  return { kind: "grant", plan: input.product.plan, planStatus: input.pastDue ? "past_due" : "active" };
}

// ── Notifications (pure) ────────────────────────────────────────────────────

/** Subscription is over: back to the baseline plan. */
export const ENDED_NOTIFICATIONS: ReadonlySet<string> = new Set(["EXPIRED", "GRACE_PERIOD_EXPIRED", "REFUND", "REVOKE"]);

/** Notices that don't change access today. */
export const INFORMATIONAL_NOTIFICATIONS: ReadonlySet<string> = new Set([
  "DID_CHANGE_RENEWAL_STATUS", "PRICE_INCREASE", "PRICE_CHANGE", "RENEWAL_EXTENSION", "RENEWAL_EXTENDED", "TEST",
  "CONSUMPTION_REQUEST", "REFUND_DECLINED", "EXTERNAL_PURCHASE_TOKEN", "METADATA_UPDATE", "MIGRATION", "RESCIND_CONSENT",
]);

export type NotificationPlan =
  | { action: "ignore"; reason: "informational" | "sandbox" }
  | { action: "apply"; downgrade: boolean; pastDue: boolean };

/**
 * What a notification does (RealShift api/billing/apple/notifications).
 *  - Sandbox DID_RENEW is never re-applied (sandbox subscriptions renew every few
 *    minutes; re-applying kept flipping RealShift's reset review account back to Pro).
 *  - A Sandbox END (EXPIRED / REFUND / REVOKE) always applies, so a TestFlight plan
 *    lapses with the sandbox subscription. It can only lower a plan Apple set.
 *  - Every other Sandbox notice applies like a production one, for any account.
 *  - DID_FAIL_TO_RENEW keeps access (billing retry); pastDue is true outside the grace period.
 */
export function planNotification(n: { notificationType: string; subtype?: string; environment?: string | null }): NotificationPlan {
  if (INFORMATIONAL_NOTIFICATIONS.has(n.notificationType)) return { action: "ignore", reason: "informational" };
  if (isTestEnvironment(n.environment) && n.notificationType === "DID_RENEW") return { action: "ignore", reason: "sandbox" };
  return {
    action: "apply",
    downgrade: ENDED_NOTIFICATIONS.has(n.notificationType),
    pastDue: n.notificationType === "DID_FAIL_TO_RENEW" && n.subtype !== "GRACE_PERIOD",
  };
}

// ── Applying (persistence injected) ─────────────────────────────────────────

/** The Apple columns every product records on the account row. */
export interface AppleIds {
  apple_original_transaction_id: string;
  apple_product_id: string;
  apple_expires_at: string | null;
  apple_environment: string | null;
}

/** The product's persistence for IAP. `kind` is the product's account kind (config.apple.products[id].kind). */
export interface AppleIapStore {
  /** The account already linked to this original transaction, or null. */
  findByOriginalTransaction(originalTransactionId: string, kind: string): Promise<string | null>;
  /** The account's billing state, or null when there is no such account of this kind. */
  loadAccount(accountId: string, kind: string): Promise<AppleAccountState | null>;
  /** Persist: always the Apple ids; plus the plan change when decision is grant / end. */
  write(accountId: string, kind: string, change: { apple: AppleIds; decision: AppleDecision }): Promise<{ error?: string | null } | void>;
}

export type ApplyResult =
  | { ok: true; accountId: string; plan: string; active: boolean; changed: boolean; expiresAt: string | null; note?: string }
  | { ok: false; status: number; error: string };

/**
 * Apply a verified transaction to the account it belongs to.
 *  - userId: the signed-in user (verify route) or null (server notification).
 *  - downgrade: true for EXPIRED / REFUND / REVOKE style notifications.
 *  - pastDue: billing retry outside the grace period.
 */
export async function applyAppleTransaction(
  config: Cfg,
  store: AppleIapStore,
  tx: AppleTransaction,
  opts: { userId: string | null; downgrade?: boolean; pastDue?: boolean; now?: number },
): Promise<ApplyResult> {
  const apple = config.apple;
  if (!apple) return { ok: false, status: 500, error: "In-app purchase is not configured for this product." };
  if (tx.bundleId !== apple.bundleId) return { ok: false, status: 400, error: "This purchase is for a different app." };
  const product = apple.products[tx.productId];
  if (!product) return { ok: false, status: 400, error: `Unknown App Store product ${tx.productId}.` };

  const linked = await store.findByOriginalTransaction(tx.originalTransactionId, product.kind);
  const who = resolveSubscriptionOwner({ linkedAccountId: linked, tokenAccountId: tokenAccountId(tx), userId: opts.userId }, config.product.name);
  if (!who.ok) return who;

  const account = await store.loadAccount(who.accountId, product.kind);
  if (!account) return { ok: false, status: 404, error: `No ${config.product.name} profile for this account.` };

  const expiresAt = tx.expiresDate ? new Date(tx.expiresDate).toISOString() : null;
  const active = !opts.downgrade && !transactionEnded(tx, opts.now);
  const decision = decideAppleGrant(config, account, { product, active, pastDue: opts.pastDue, environment: tx.environment ?? null, tx });
  if (decision.kind === "refuse") return { ok: false, status: decision.status, error: decision.error };

  const ids: AppleIds = {
    apple_original_transaction_id: tx.originalTransactionId,
    apple_product_id: tx.productId,
    apple_expires_at: expiresAt,
    apple_environment: tx.environment ?? null,
  };
  // A stale replay must not overwrite the newer Apple ids either.
  if (!(decision.kind === "record" && decision.reason === "stale")) {
    const res = await store.write(who.accountId, product.kind, { apple: ids, decision });
    if (res && res.error) return { ok: false, status: 500, error: res.error };
  }

  const current = account.plan ?? baseline(config);
  const plan = decision.kind === "grant" || decision.kind === "end" ? decision.plan : current;
  return {
    ok: true,
    accountId: who.accountId,
    plan,
    active: decision.kind === "grant",
    changed: decision.kind === "grant" || decision.kind === "end",
    expiresAt,
    ...(decision.kind === "record" ? { note: decision.reason } : {}),
  };
}

/** Idempotency log for notifications (apple_iap_events, keyed by notification_uuid). */
export interface AppleEventLog {
  seen(notificationUUID: string): Promise<boolean>;
  record(event: {
    notification_uuid: string;
    notification_type: string;
    subtype: string | null;
    environment: string | null;
    original_transaction_id: string | null;
    product_id: string | null;
    account_id: string | null;
    result: string;
  }): Promise<void>;
}

export interface NotificationDeps {
  config: Cfg;
  store: AppleIapStore;
  events: AppleEventLog;
  /** @deprecated Not read: test-environment notifications apply for every account (RealShift parity). */
  isReviewAccount?: (accountId: string, kind: string) => Promise<boolean>;
  /** Tests only. */
  rootSha256?: string;
}

/**
 * App Store Server Notifications v2 handler, framework-free: give it the request's
 * `signedPayload` and return `Response.json(r.body, { status: r.status })`. Answers 200
 * once handled or ignorable so Apple stops retrying; 400 when it isn't Apple's; 500 only
 * when we want Apple to retry. Configure the URL in App Store Connect for Production AND
 * Sandbox.
 */
export async function handleAppStoreNotification(signedPayload: unknown, deps: NotificationDeps): Promise<{ status: number; body: Record<string, unknown> }> {
  if (typeof signedPayload !== "string" || !signedPayload) return { status: 400, body: { error: "signedPayload required" } };
  const apple = deps.config.apple;
  if (!apple) return { status: 500, body: { error: "In-app purchase is not configured for this product." } };

  let n: AppleNotification;
  try {
    n = verifyAppleJws<AppleNotification>(signedPayload, { rootSha256: deps.rootSha256 });
  } catch (e) {
    return { status: 400, body: { error: e instanceof AppleJwsError ? e.message : "unreadable" } };
  }
  if (!n.notificationUUID) return { status: 400, body: { error: "notificationUUID missing" } };
  if (n.data?.bundleId && n.data.bundleId !== apple.bundleId) return { status: 200, body: { ok: true, result: "other app" } };
  if (await deps.events.seen(n.notificationUUID)) return { status: 200, body: { ok: true, duplicate: true } };

  let result = "ignored";
  let tx: AppleTransaction | null = null;
  let accountId: string | null = null;
  if (n.data?.signedTransactionInfo) {
    try {
      tx = verifyAppleJws<AppleTransaction>(n.data.signedTransactionInfo, { rootSha256: deps.rootSha256 });
    } catch {
      return { status: 400, body: { error: "bad signedTransactionInfo" } };
    }
    const kind = apple.products[tx.productId]?.kind ?? "account";
    accountId = (await deps.store.findByOriginalTransaction(tx.originalTransactionId, kind)) ?? tokenAccountId(tx);
    const plan = planNotification({ notificationType: n.notificationType, subtype: n.subtype, environment: n.data.environment ?? tx.environment });
    if (plan.action === "ignore") {
      result = `ignored:${plan.reason}`;
    } else {
      const r = await applyAppleTransaction(deps.config, deps.store, tx, { userId: null, downgrade: plan.downgrade, pastDue: plan.pastDue });
      if (!r.ok && r.status >= 500) return { status: 500, body: { error: r.error } }; // let Apple retry
      result = r.ok ? `${r.plan}${r.active ? "" : ":inactive"}${r.note ? `:${r.note}` : ""}` : `error:${r.error}`;
      if (r.ok) accountId = r.accountId;
    }
  }

  await deps.events.record({
    notification_uuid: n.notificationUUID,
    notification_type: n.notificationType,
    subtype: n.subtype ?? null,
    environment: n.data?.environment ?? null,
    original_transaction_id: tx?.originalTransactionId ?? null,
    product_id: tx?.productId ?? null,
    account_id: accountId,
    result: result.slice(0, 500),
  });
  return { status: 200, body: { ok: true, result } };
}

/** The StoreKit verify route (POST /api/iap/verify): the signed-in user posts a transaction JWS. */
export async function verifyAndApplyTransaction(
  signedTransaction: unknown,
  deps: { config: Cfg; store: AppleIapStore; userId: string; rootSha256?: string },
): Promise<{ status: number; body: Record<string, unknown> }> {
  let tx: AppleTransaction;
  try {
    tx = verifyAppleJws<AppleTransaction>(signedTransaction, { rootSha256: deps.rootSha256 });
  } catch (e) {
    return { status: 400, body: { error: e instanceof AppleJwsError ? e.message : "unreadable" } };
  }
  const r = await applyAppleTransaction(deps.config, deps.store, tx, { userId: deps.userId });
  if (!r.ok) return { status: r.status, body: { error: r.error } };
  return { status: 200, body: { ok: true, plan: r.plan, active: r.active, expiresAt: r.expiresAt, ...(r.note ? { note: r.note } : {}) } };
}
