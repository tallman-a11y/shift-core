'use strict';

var crypto = require('crypto');

// src/iap.ts

// src/config.ts
function planRank(config, plan) {
  if (!plan || !config.plans) return -1;
  return config.plans.order.indexOf(plan);
}

// src/iap.ts
var APPLE_ROOT_G3_SHA256 = "63:34:3A:BF:B8:9A:6A:03:EB:B5:7E:9B:3F:5F:A7:BE:7C:4F:5C:75:6F:30:17:B3:A8:C4:88:C3:65:3E:91:79";
var OID_LEAF = Buffer.from("060a2a864886f76364060b01", "hex");
var OID_INTERMEDIATE = Buffer.from("060a2a864886f76364060201", "hex");
var AppleJwsError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "AppleJwsError";
  }
};
function verifyAppleJws(jws, opts = {}) {
  if (typeof jws !== "string") throw new AppleJwsError("not a JWS");
  const parts = jws.split(".");
  if (parts.length !== 3) throw new AppleJwsError("not a JWS");
  const [h, p, s] = parts;
  let header;
  try {
    header = JSON.parse(Buffer.from(h, "base64url").toString("utf8"));
  } catch {
    throw new AppleJwsError("unreadable JWS header");
  }
  if (!header || header.alg !== "ES256" || !Array.isArray(header.x5c) || header.x5c.length !== 3) {
    throw new AppleJwsError("unexpected JWS header");
  }
  let leaf, inter, root;
  try {
    [leaf, inter, root] = header.x5c.map((b64) => new crypto.X509Certificate(Buffer.from(b64, "base64")));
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
  let payload;
  try {
    payload = JSON.parse(Buffer.from(p, "base64url").toString("utf8"));
  } catch {
    throw new AppleJwsError("unreadable JWS payload");
  }
  if (!payload || typeof payload !== "object") throw new AppleJwsError("unreadable JWS payload");
  const at = typeof payload.signedDate === "number" ? payload.signedDate : Date.now();
  for (const c of [leaf, inter]) {
    if (at < Date.parse(c.validFrom) || at > Date.parse(c.validTo)) throw new AppleJwsError("certificate expired");
  }
  const ok = crypto.verify("sha256", Buffer.from(`${h}.${p}`), { key: leaf.publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(s, "base64url"));
  if (!ok) throw new AppleJwsError("bad signature");
  return payload;
}
function isTestEnvironment(environment) {
  return environment === "Sandbox" || environment === "Xcode" || environment === "LocalTesting";
}
var SANDBOX_NOT_APPLIED = "This was an App Store test purchase (TestFlight or Sandbox), so it doesn\u2019t change your account. You were not charged.";
var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function tokenAccountId(tx) {
  return typeof tx.appAccountToken === "string" && UUID_RE.test(tx.appAccountToken) ? tx.appAccountToken.toLowerCase() : null;
}
function transactionEnded(tx, now = Date.now()) {
  return !!tx.revocationDate || !!tx.expiresDate && tx.expiresDate < now;
}
function isFlaggedReviewAccount(user, list) {
  const flagged = (list ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (!flagged.length) return false;
  return !!user.id && flagged.includes(user.id.toLowerCase()) || !!user.email && flagged.includes(user.email.trim().toLowerCase());
}
function resolveSubscriptionOwner(input, productName = "Shift") {
  const owner = input.linkedAccountId ?? input.tokenAccountId ?? input.userId;
  if (!owner) return { ok: false, status: 404, error: `No ${productName} account for this subscription.` };
  if (input.userId && owner !== input.userId) {
    return { ok: false, status: 409, error: `This App Store subscription belongs to a different ${productName} account.` };
  }
  return { ok: true, accountId: owner };
}
function baseline(config) {
  return config.plans?.baseline ?? "trial";
}
function livePlan(config, a) {
  return !!a.plan && a.plan !== baseline(config) && a.plan !== "trial" && a.planStatus !== "canceled";
}
function isStripeBilled(config, a) {
  return a.billingSource !== "apple" && !!a.stripeActive && livePlan(config, a);
}
function isManualPlan(config, a) {
  return a.billingSource !== "apple" && !a.stripeActive && livePlan(config, a);
}
function purchaseBlock(config, a) {
  if (a.isDemo) return "demo";
  if (a.isFounder || a.billingSource === "founder") return "founder";
  if (isStripeBilled(config, a)) return "external";
  if (a.seatPlan) return "seat";
  if (isManualPlan(config, a)) return "managed";
  return null;
}
function decideAppleGrant(config, a, input) {
  const name = config.product.name;
  if (a.isDemo) return { kind: "refuse", status: 409, error: "The sample account can\u2019t hold an App Store subscription." };
  if (a.isFounder || a.billingSource === "founder") return { kind: "record", reason: "founder" };
  const tx = input.tx;
  if (tx && !tx.revocationDate && a.appleOriginalTransactionId && a.appleOriginalTransactionId === tx.originalTransactionId && a.appleExpiresAt != null && typeof tx.expiresDate === "number") {
    const stored = typeof a.appleExpiresAt === "number" ? a.appleExpiresAt : Date.parse(a.appleExpiresAt);
    if (Number.isFinite(stored) && tx.expiresDate < stored) return { kind: "record", reason: "stale" };
  }
  if (!input.active) {
    if (a.billingSource !== "apple") return { kind: "record", reason: "not-apple" };
    if (a.stripeActive && livePlan(config, a)) return { kind: "record", reason: "stripe" };
    return { kind: "end", plan: baseline(config) };
  }
  if (isTestEnvironment(input.environment) && a.reviewAccount !== true) {
    return { kind: "refuse", status: 409, error: SANDBOX_NOT_APPLIED };
  }
  const rank = (p) => planRank(config, p);
  if (isStripeBilled(config, a)) {
    const policy = config.apple?.onStripeBilled ?? "refuse";
    if (policy === "refuse") {
      return {
        kind: "refuse",
        status: 409,
        error: `Your ${name} account is billed outside the app, so this App Store purchase wasn\u2019t applied. You can ask Apple for a refund in your App Store purchase history.`
      };
    }
    if (rank(input.product.plan) <= rank(a.plan)) return { kind: "record", reason: "higher-plan" };
  }
  if (a.seatPlan && rank(a.seatPlan) >= rank(input.product.plan)) return { kind: "record", reason: "seat" };
  if (isManualPlan(config, a) && rank(a.plan) >= rank(input.product.plan)) return { kind: "record", reason: "higher-plan" };
  return { kind: "grant", plan: input.product.plan, planStatus: input.pastDue ? "past_due" : "active" };
}
var ENDED_NOTIFICATIONS = /* @__PURE__ */ new Set(["EXPIRED", "GRACE_PERIOD_EXPIRED", "REFUND", "REVOKE"]);
var INFORMATIONAL_NOTIFICATIONS = /* @__PURE__ */ new Set([
  "DID_CHANGE_RENEWAL_STATUS",
  "PRICE_INCREASE",
  "PRICE_CHANGE",
  "RENEWAL_EXTENSION",
  "RENEWAL_EXTENDED",
  "TEST",
  "CONSUMPTION_REQUEST",
  "REFUND_DECLINED",
  "EXTERNAL_PURCHASE_TOKEN",
  "METADATA_UPDATE",
  "MIGRATION",
  "RESCIND_CONSENT"
]);
function planNotification(n, opts) {
  if (INFORMATIONAL_NOTIFICATIONS.has(n.notificationType)) return { action: "ignore", reason: "informational" };
  if (isTestEnvironment(n.environment)) {
    if (n.notificationType === "DID_RENEW") return { action: "ignore", reason: "sandbox" };
    if (!ENDED_NOTIFICATIONS.has(n.notificationType) && !opts.reviewAccount) return { action: "ignore", reason: "sandbox" };
  }
  return {
    action: "apply",
    downgrade: ENDED_NOTIFICATIONS.has(n.notificationType),
    pastDue: n.notificationType === "DID_FAIL_TO_RENEW" && n.subtype !== "GRACE_PERIOD"
  };
}
async function applyAppleTransaction(config, store, tx, opts) {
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
  const ids = {
    apple_original_transaction_id: tx.originalTransactionId,
    apple_product_id: tx.productId,
    apple_expires_at: expiresAt,
    apple_environment: tx.environment ?? null
  };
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
    ...decision.kind === "record" ? { note: decision.reason } : {}
  };
}
async function handleAppStoreNotification(signedPayload, deps) {
  if (typeof signedPayload !== "string" || !signedPayload) return { status: 400, body: { error: "signedPayload required" } };
  const apple = deps.config.apple;
  if (!apple) return { status: 500, body: { error: "In-app purchase is not configured for this product." } };
  let n;
  try {
    n = verifyAppleJws(signedPayload, { rootSha256: deps.rootSha256 });
  } catch (e) {
    return { status: 400, body: { error: e instanceof AppleJwsError ? e.message : "unreadable" } };
  }
  if (!n.notificationUUID) return { status: 400, body: { error: "notificationUUID missing" } };
  if (n.data?.bundleId && n.data.bundleId !== apple.bundleId) return { status: 200, body: { ok: true, result: "other app" } };
  if (await deps.events.seen(n.notificationUUID)) return { status: 200, body: { ok: true, duplicate: true } };
  let result = "ignored";
  let tx = null;
  let accountId = null;
  if (n.data?.signedTransactionInfo) {
    try {
      tx = verifyAppleJws(n.data.signedTransactionInfo, { rootSha256: deps.rootSha256 });
    } catch {
      return { status: 400, body: { error: "bad signedTransactionInfo" } };
    }
    const kind = apple.products[tx.productId]?.kind ?? "account";
    accountId = await deps.store.findByOriginalTransaction(tx.originalTransactionId, kind) ?? tokenAccountId(tx);
    const reviewAccount = accountId ? deps.isReviewAccount ? await deps.isReviewAccount(accountId, kind) : (await deps.store.loadAccount(accountId, kind))?.reviewAccount === true : false;
    const plan = planNotification({ notificationType: n.notificationType, subtype: n.subtype, environment: n.data.environment ?? tx.environment }, { reviewAccount });
    if (plan.action === "ignore") {
      result = `ignored:${plan.reason}`;
    } else {
      const r = await applyAppleTransaction(deps.config, deps.store, tx, { userId: null, downgrade: plan.downgrade, pastDue: plan.pastDue });
      if (!r.ok && r.status >= 500) return { status: 500, body: { error: r.error } };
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
    result: result.slice(0, 500)
  });
  return { status: 200, body: { ok: true, result } };
}
async function verifyAndApplyTransaction(signedTransaction, deps) {
  let tx;
  try {
    tx = verifyAppleJws(signedTransaction, { rootSha256: deps.rootSha256 });
  } catch (e) {
    return { status: 400, body: { error: e instanceof AppleJwsError ? e.message : "unreadable" } };
  }
  const r = await applyAppleTransaction(deps.config, deps.store, tx, { userId: deps.userId });
  if (!r.ok) return { status: r.status, body: { error: r.error } };
  return { status: 200, body: { ok: true, plan: r.plan, active: r.active, expiresAt: r.expiresAt, ...r.note ? { note: r.note } : {} } };
}

exports.APPLE_ROOT_G3_SHA256 = APPLE_ROOT_G3_SHA256;
exports.AppleJwsError = AppleJwsError;
exports.ENDED_NOTIFICATIONS = ENDED_NOTIFICATIONS;
exports.INFORMATIONAL_NOTIFICATIONS = INFORMATIONAL_NOTIFICATIONS;
exports.SANDBOX_NOT_APPLIED = SANDBOX_NOT_APPLIED;
exports.applyAppleTransaction = applyAppleTransaction;
exports.decideAppleGrant = decideAppleGrant;
exports.handleAppStoreNotification = handleAppStoreNotification;
exports.isFlaggedReviewAccount = isFlaggedReviewAccount;
exports.isStripeBilled = isStripeBilled;
exports.isTestEnvironment = isTestEnvironment;
exports.planNotification = planNotification;
exports.purchaseBlock = purchaseBlock;
exports.resolveSubscriptionOwner = resolveSubscriptionOwner;
exports.tokenAccountId = tokenAccountId;
exports.transactionEnded = transactionEnded;
exports.verifyAndApplyTransaction = verifyAndApplyTransaction;
exports.verifyAppleJws = verifyAppleJws;
