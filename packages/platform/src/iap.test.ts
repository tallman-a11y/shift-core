// Ported from FundShift fix/iap lib/__tests__/appleIap.test.ts + appleNotifications.test.ts,
// AgentShift build2/backend src/lib/apple-iap.test.ts and RealShift lib/__tests__/appleIap.test.ts.
import { describe, expect, it } from "vitest";
import {
  AppleJwsError,
  applyAppleTransaction,
  decideAppleGrant,
  handleAppStoreNotification,
  isFlaggedReviewAccount,
  isTestEnvironment,
  planNotification,
  purchaseBlock,
  resolveSubscriptionOwner,
  tokenAccountId,
  transactionEnded,
  verifyAndApplyTransaction,
  verifyAppleJws,
  type AppleAccountState,
  type AppleDecision,
  type AppleEventLog,
  type AppleIapStore,
  type AppleTransaction,
} from "./iap";
import { INTER, jws, LEAF, ROOT, ROOT_FP } from "./__fixtures__/apple-chain";
import { AGENTSHIFT, FUNDSHIFT, REALSHIFT } from "./__fixtures__/products";

const DAY = 86_400_000;
const NOW = Date.parse("2026-11-28T18:00:00Z");
const FUTURE = Date.UTC(2030, 0, 1);
const USER = "11111111-2222-4333-8444-555555555555";
const OTHER = "99999999-2222-4333-8444-555555555555";
const AS_SOLO = "com.allmanshift.agentshift.solo.monthly";
const AS_PRO = "com.allmanshift.agentshift.pro.monthly";

describe("verifyAppleJws", () => {
  const tx = { transactionId: "1", originalTransactionId: "1", bundleId: "com.allmanshift.agentshift", productId: AS_PRO, signedDate: Date.now() };
  it("accepts a correctly signed chain that ends at the pinned root", () => {
    expect(verifyAppleJws(jws(tx), { rootSha256: ROOT_FP })).toMatchObject({ productId: AS_PRO });
  });
  it("rejects any root other than Apple Root CA G3 by default", () => {
    expect(() => verifyAppleJws(jws(tx))).toThrow("root is not Apple Root CA G3");
  });
  it("rejects a tampered payload (Solo → Pro)", () => {
    const [h, , s] = jws({ ...tx, productId: AS_SOLO }).split(".");
    const forged = Buffer.from(JSON.stringify(tx)).toString("base64url");
    expect(() => verifyAppleJws(`${h}.${forged}.${s}`, { rootSha256: ROOT_FP })).toThrow("bad signature");
  });
  it("rejects a chain whose intermediate lacks Apple's marker, or whose order is wrong", () => {
    expect(() => verifyAppleJws(jws(tx, [LEAF, LEAF, ROOT]), { rootSha256: ROOT_FP })).toThrow(AppleJwsError);
    expect(() => verifyAppleJws(jws(tx, [INTER, LEAF, ROOT]), { rootSha256: ROOT_FP })).toThrow(AppleJwsError);
  });
  it("rejects garbage, non-strings, an unreadable header and an unsigned (alg none) token", () => {
    expect(() => verifyAppleJws("not-a-jws")).toThrow(AppleJwsError);
    expect(() => verifyAppleJws(42)).toThrow("not a JWS");
    expect(() => verifyAppleJws("@@@.e30.x")).toThrow("unreadable JWS header");
    const none = `${Buffer.from(JSON.stringify({ alg: "none" })).toString("base64url")}.${Buffer.from("{}").toString("base64url")}.`;
    expect(() => verifyAppleJws(none)).toThrow("unexpected JWS header");
    const badChain = `${Buffer.from(JSON.stringify({ alg: "ES256", x5c: ["a", "b", "c"] })).toString("base64url")}.e30.x`;
    expect(() => verifyAppleJws(badChain)).toThrow("unreadable certificate chain");
  });
  it("rejects a payload signed after the certificates expired", () => {
    expect(() => verifyAppleJws(jws({ ...tx, signedDate: Date.parse("2050-01-01") }), { rootSha256: ROOT_FP })).toThrow("certificate expired");
  });
});

describe("transaction helpers", () => {
  it("reads the appAccountToken as a lower-case account id, and nothing else", () => {
    expect(tokenAccountId({ appAccountToken: USER.toUpperCase() })).toBe(USER);
    expect(tokenAccountId({ appAccountToken: "not-a-uuid" })).toBeNull();
    expect(tokenAccountId({})).toBeNull();
  });
  it("is ended when revoked or past expiry", () => {
    const now = 1_800_000_000_000;
    expect(transactionEnded({ expiresDate: now + 1 }, now)).toBe(false);
    expect(transactionEnded({ expiresDate: now - 1 }, now)).toBe(true);
    expect(transactionEnded({ expiresDate: now + 1, revocationDate: now - 5 }, now)).toBe(true);
  });
  it("test environments are Sandbox, Xcode and LocalTesting", () => {
    for (const e of ["Sandbox", "Xcode", "LocalTesting"]) expect(isTestEnvironment(e)).toBe(true);
    expect(isTestEnvironment("Production")).toBe(false);
    expect(isTestEnvironment(null)).toBe(false);
  });
  it("review accounts from an env list (FundShift APPLE_IAP_REVIEW_ACCOUNTS): ids or emails, case-insensitive", () => {
    expect(isFlaggedReviewAccount({ id: USER }, ` ${USER.toUpperCase()} , review@x.com`)).toBe(true);
    expect(isFlaggedReviewAccount({ email: "Review@X.com" }, "review@x.com")).toBe(true);
    expect(isFlaggedReviewAccount({ id: OTHER, email: "a@b.c" }, "review@x.com")).toBe(false);
    expect(isFlaggedReviewAccount({ id: USER }, "")).toBe(false);
  });
});

describe("resolveSubscriptionOwner — a subscription is never claimed by a second account", () => {
  it("the linked account wins, then the token, then the caller", () => {
    expect(resolveSubscriptionOwner({ linkedAccountId: USER, tokenAccountId: OTHER, userId: null })).toEqual({ ok: true, accountId: USER });
    expect(resolveSubscriptionOwner({ linkedAccountId: null, tokenAccountId: OTHER, userId: null })).toEqual({ ok: true, accountId: OTHER });
    expect(resolveSubscriptionOwner({ linkedAccountId: null, tokenAccountId: null, userId: USER })).toEqual({ ok: true, accountId: USER });
  });
  it("409 when a signed-in caller presents someone else's subscription (linked or by token)", () => {
    expect(resolveSubscriptionOwner({ linkedAccountId: OTHER, tokenAccountId: null, userId: USER }, "FundShift")).toEqual({ ok: false, status: 409, error: "This App Store subscription belongs to a different FundShift account." });
    expect(resolveSubscriptionOwner({ linkedAccountId: null, tokenAccountId: OTHER, userId: USER })).toMatchObject({ ok: false, status: 409 });
  });
  it("404 when nobody owns it", () => {
    expect(resolveSubscriptionOwner({ linkedAccountId: null, tokenAccountId: null, userId: null })).toMatchObject({ ok: false, status: 404 });
  });
});

const acct = (a: Partial<AppleAccountState> = {}): AppleAccountState => ({ plan: "trial", ...a });
const pro = { plan: "pro" };
const solo = { plan: "solo" };

describe("purchaseBlock — never double-bill (AgentShift)", () => {
  it("lets a trial, an expired trial and an Apple subscriber buy", () => {
    expect(purchaseBlock(AGENTSHIFT, acct({ planStatus: "trialing" }))).toBeNull();
    expect(purchaseBlock(AGENTSHIFT, acct({ planStatus: "canceled", stripeActive: false }))).toBeNull();
    expect(purchaseBlock(AGENTSHIFT, acct({ plan: "solo", planStatus: "active", billingSource: "apple" }))).toBeNull();
  });
  it("blocks a Stripe-billed plan, a seat, a hand-set plan, the demo and founders", () => {
    expect(purchaseBlock(AGENTSHIFT, acct({ plan: "pro", planStatus: "active", stripeActive: true }))).toBe("external");
    expect(purchaseBlock(AGENTSHIFT, acct({ plan: "solo", planStatus: "past_due", stripeActive: true }))).toBe("external");
    expect(purchaseBlock(AGENTSHIFT, acct({ seatPlan: "brokerage" }))).toBe("seat");
    expect(purchaseBlock(AGENTSHIFT, acct({ plan: "enterprise", planStatus: "active" }))).toBe("managed");
    expect(purchaseBlock(AGENTSHIFT, acct({ plan: "pro", planStatus: "active", isDemo: true }))).toBe("demo");
    expect(purchaseBlock(AGENTSHIFT, acct({ plan: "enterprise", isFounder: true }))).toBe("founder");
  });
});

describe("decideAppleGrant — never lowers a Stripe, seat or hand-set tier", () => {
  const d = (a: AppleAccountState, product: { plan: string }, active: boolean, extra: { pastDue?: boolean; environment?: string } = {}, cfg = AGENTSHIFT): AppleDecision =>
    decideAppleGrant(cfg, a, { product, active, environment: extra.environment ?? "Production", pastDue: extra.pastDue });

  it("grants an active purchase on a trial; past_due on a billing retry", () => {
    expect(d(acct({ planStatus: "trialing" }), pro, true)).toEqual({ kind: "grant", plan: "pro", planStatus: "active" });
    expect(d(acct({ plan: "solo", planStatus: "active", billingSource: "apple" }), pro, true, { pastDue: true })).toEqual({ kind: "grant", plan: "pro", planStatus: "past_due" });
  });
  it("an Apple-billed downgrade within the group follows Apple", () => {
    expect(d(acct({ plan: "pro", billingSource: "apple" }), solo, true)).toEqual({ kind: "grant", plan: "solo", planStatus: "active" });
  });
  it("refuses an active purchase on a Stripe-billed row (409) under the default 'refuse' policy", () => {
    expect(d(acct({ plan: "solo", planStatus: "active", stripeActive: true }), pro, true)).toMatchObject({ kind: "refuse", status: 409 });
    expect(d(acct({ plan: "team", planStatus: "active", stripeActive: true }), pro, true)).toMatchObject({ kind: "refuse", status: 409 });
  });
  it("FundShift 'raise-only': keeps a Stripe plan at or above, raises a lower one", () => {
    const f = (a: AppleAccountState, plan: string) => d(a, { plan }, true, {}, FUNDSHIFT);
    expect(f(acct({ plan: "pro", billingSource: "stripe", stripeActive: true }), "starter")).toEqual({ kind: "record", reason: "higher-plan" });
    expect(f(acct({ plan: "pro", billingSource: "stripe", stripeActive: true }), "pro")).toEqual({ kind: "record", reason: "higher-plan" });
    expect(f(acct({ plan: "starter", billingSource: "stripe", stripeActive: true }), "elite")).toEqual({ kind: "grant", plan: "elite", planStatus: "active" });
  });
  it("records only when a hand-set / org plan or a seat is at or above the product", () => {
    expect(d(acct({ plan: "enterprise", planStatus: "active" }), pro, true)).toEqual({ kind: "record", reason: "higher-plan" });
    expect(d(acct({ plan: "pro", planStatus: "active" }), solo, true)).toEqual({ kind: "record", reason: "higher-plan" });
    expect(d(acct({ plan: "solo", planStatus: "active" }), pro, true)).toEqual({ kind: "grant", plan: "pro", planStatus: "active" });
    expect(d(acct({ seatPlan: "brokerage" }), pro, true)).toEqual({ kind: "record", reason: "seat" });
    expect(d(acct({ seatPlan: "solo" }), pro, true)).toEqual({ kind: "grant", plan: "pro", planStatus: "active" });
  });
  it("ends only a plan Apple set, and never one a live Stripe subscription pays for", () => {
    expect(d(acct({ plan: "pro", planStatus: "active", billingSource: "apple" }), pro, false)).toEqual({ kind: "end", plan: "trial" });
    expect(d(acct({ plan: "pro", planStatus: "active", stripeActive: true }), pro, false)).toEqual({ kind: "record", reason: "not-apple" });
    expect(d(acct({ plan: "brokerage", planStatus: "active", billingSource: "apple", stripeActive: true }), pro, false)).toEqual({ kind: "record", reason: "stripe" });
    expect(decideAppleGrant(REALSHIFT, acct({ plan: "pro", billingSource: "apple" }), { product: pro, active: false })).toEqual({ kind: "end", plan: "starter" });
  });
  it("a test-environment purchase is granted to ANY account (RealShift's approved rule; App Review buys in the sandbox)", () => {
    for (const environment of ["Sandbox", "Xcode", "LocalTesting"]) {
      expect(d(acct(), pro, true, { environment })).toEqual({ kind: "grant", plan: "pro", planStatus: "active" });
    }
  });
  it("a test-environment grant still never lowers a live Stripe, seat, founder or hand-set plan", () => {
    const sb = { environment: "Sandbox" };
    expect(d(acct({ plan: "team", planStatus: "active", stripeActive: true }), pro, true, sb)).toMatchObject({ kind: "refuse", status: 409 });
    expect(d(acct({ seatPlan: "brokerage" }), pro, true, sb)).toEqual({ kind: "record", reason: "seat" });
    expect(d(acct({ isFounder: true }), pro, true, sb)).toEqual({ kind: "record", reason: "founder" });
    expect(d(acct({ plan: "enterprise", planStatus: "active" }), solo, true, sb)).toEqual({ kind: "record", reason: "higher-plan" });
  });
  it("refuses the sample account; never touches a founder", () => {
    expect(d(acct({ plan: "pro", isDemo: true }), pro, true)).toMatchObject({ kind: "refuse", status: 409 });
    expect(d(acct({ plan: "enterprise", billingSource: "founder" }), solo, false)).toEqual({ kind: "record", reason: "founder" });
    expect(d(acct({ isFounder: true }), pro, true)).toEqual({ kind: "record", reason: "founder" });
  });
  it("a replayed older period of the same subscription is stale — but a revocation of it is not", () => {
    const a = acct({ plan: "pro", billingSource: "apple", appleOriginalTransactionId: "1000", appleExpiresAt: new Date(NOW + 30 * DAY).toISOString() });
    expect(decideAppleGrant(AGENTSHIFT, a, { product: pro, active: false, tx: { originalTransactionId: "1000", expiresDate: NOW - DAY } })).toEqual({ kind: "record", reason: "stale" });
    expect(decideAppleGrant(AGENTSHIFT, a, { product: pro, active: false, tx: { originalTransactionId: "1000", expiresDate: NOW - DAY, revocationDate: NOW } }).kind).toBe("end");
  });
});

describe("planNotification", () => {
  it("ignores informational notices", () => {
    for (const t of ["DID_CHANGE_RENEWAL_STATUS", "PRICE_INCREASE", "TEST", "CONSUMPTION_REQUEST", "REFUND_DECLINED", "EXTERNAL_PURCHASE_TOKEN"]) {
      expect(planNotification({ notificationType: t })).toEqual({ action: "ignore", reason: "informational" });
    }
  });
  it("never re-applies a Sandbox DID_RENEW (RealShift 11/08); a production renewal applies", () => {
    expect(planNotification({ notificationType: "DID_RENEW", environment: "Sandbox" })).toEqual({ action: "ignore", reason: "sandbox" });
    expect(planNotification({ notificationType: "DID_RENEW", environment: "Xcode" })).toEqual({ action: "ignore", reason: "sandbox" });
    expect(planNotification({ notificationType: "DID_RENEW", environment: "Production" })).toEqual({ action: "apply", downgrade: false, pastDue: false });
  });
  it("every other Sandbox notice applies for any account; a Sandbox EXPIRED or REFUND always lowers", () => {
    expect(planNotification({ notificationType: "SUBSCRIBED", environment: "Sandbox" })).toEqual({ action: "apply", downgrade: false, pastDue: false });
    expect(planNotification({ notificationType: "REFUND", environment: "Sandbox" })).toEqual({ action: "apply", downgrade: true, pastDue: false });
    expect(planNotification({ notificationType: "EXPIRED", environment: "Sandbox" })).toEqual({ action: "apply", downgrade: true, pastDue: false });
    expect(planNotification({ notificationType: "REFUND", environment: "Xcode" })).toEqual({ action: "apply", downgrade: true, pastDue: false });
  });
  it("maps production expiry, refund, billing failure, a reversed refund and an upgrade", () => {
    const p = (notificationType: string, subtype?: string) => planNotification({ notificationType, subtype, environment: "Production" });
    expect(p("EXPIRED")).toEqual({ action: "apply", downgrade: true, pastDue: false });
    expect(p("GRACE_PERIOD_EXPIRED")).toEqual({ action: "apply", downgrade: true, pastDue: false });
    expect(p("REVOKE")).toEqual({ action: "apply", downgrade: true, pastDue: false });
    expect(p("DID_FAIL_TO_RENEW")).toEqual({ action: "apply", downgrade: false, pastDue: true });
    expect(p("DID_FAIL_TO_RENEW", "GRACE_PERIOD")).toEqual({ action: "apply", downgrade: false, pastDue: false });
    expect(p("REFUND_REVERSED")).toEqual({ action: "apply", downgrade: false, pastDue: false });
    expect(p("DID_CHANGE_RENEWAL_PREF", "UPGRADE")).toEqual({ action: "apply", downgrade: false, pastDue: false });
  });
});

// ── An in-memory store, the way a product wires its table ────────────────────
type Row = AppleAccountState & { id: string; kind?: string; writes?: number; appleIds?: unknown };
function memStore(rows: Row[]): AppleIapStore & { rows: Row[] } {
  return {
    rows,
    async findByOriginalTransaction(otid, kind) {
      return rows.find((r) => r.appleOriginalTransactionId === otid && (r.kind ?? "account") === kind)?.id ?? null;
    },
    async loadAccount(id, kind) {
      return rows.find((r) => r.id === id && (r.kind ?? "account") === kind) ?? null;
    },
    async write(id, kind, { apple, decision }) {
      const r = rows.find((x) => x.id === id && (x.kind ?? "account") === kind)!;
      r.writes = (r.writes ?? 0) + 1;
      r.appleIds = apple;
      r.appleOriginalTransactionId = apple.apple_original_transaction_id;
      r.appleExpiresAt = apple.apple_expires_at;
      if (decision.kind === "grant") Object.assign(r, { plan: decision.plan, planStatus: decision.planStatus, billingSource: "apple" });
      if (decision.kind === "end") Object.assign(r, { plan: decision.plan, planStatus: "canceled", billingSource: null });
    },
  };
}
const t = (over: Partial<AppleTransaction> = {}): AppleTransaction => ({
  transactionId: "2000000001", originalTransactionId: "2000000000", bundleId: "com.allmanshift.agentshift",
  productId: AS_SOLO, expiresDate: FUTURE, appAccountToken: USER, environment: "Production", ...over,
});

describe("applyAppleTransaction (persistence injected)", () => {
  it("grants Solo to the purchasing trial account and records the Apple ids", async () => {
    const s = memStore([{ id: USER, plan: "trial", planStatus: "trialing" }]);
    const r = await applyAppleTransaction(AGENTSHIFT, s, t(), { userId: USER });
    expect(r).toEqual({ ok: true, accountId: USER, plan: "solo", active: true, changed: true, expiresAt: "2030-01-01T00:00:00.000Z" });
    expect(s.rows[0]).toMatchObject({ plan: "solo", planStatus: "active", billingSource: "apple" });
    expect(s.rows[0].appleIds).toEqual({ apple_original_transaction_id: "2000000000", apple_product_id: AS_SOLO, apple_expires_at: "2030-01-01T00:00:00.000Z", apple_environment: "Production" });
  });
  it("refuses another app and an unknown product (400)", async () => {
    const s = memStore([{ id: USER, plan: "trial" }]);
    expect(await applyAppleTransaction(AGENTSHIFT, s, t({ bundleId: "com.allmanshift.realshift" }), { userId: USER })).toMatchObject({ ok: false, status: 400 });
    expect(await applyAppleTransaction(AGENTSHIFT, s, t({ productId: "com.allmanshift.agentshift.team.monthly" }), { userId: USER })).toMatchObject({ ok: false, status: 400 });
  });
  it("never lets a second account claim a linked subscription (409)", async () => {
    const s = memStore([
      { id: OTHER, plan: "solo", billingSource: "apple", appleOriginalTransactionId: "2000000000" },
      { id: USER, plan: "trial" },
    ]);
    expect(await applyAppleTransaction(AGENTSHIFT, s, t(), { userId: USER })).toMatchObject({ ok: false, status: 409 });
  });
  it("an expiry notification lowers an Apple plan to the baseline", async () => {
    const s = memStore([{ id: USER, plan: "pro", planStatus: "active", billingSource: "apple", appleOriginalTransactionId: "2000000000" }]);
    const r = await applyAppleTransaction(AGENTSHIFT, s, t({ productId: AS_PRO, appAccountToken: undefined }), { userId: null, downgrade: true });
    expect(r).toMatchObject({ ok: true, plan: "trial", active: false, changed: true });
    expect(s.rows[0]).toMatchObject({ plan: "trial", planStatus: "canceled", billingSource: null });
  });
  it("an expiry never touches a Stripe plan bought later on the web", async () => {
    const s = memStore([{ id: USER, plan: "brokerage", planStatus: "active", billingSource: "apple", stripeActive: true, appleOriginalTransactionId: "2000000000" }]);
    const r = await applyAppleTransaction(AGENTSHIFT, s, t({ productId: AS_PRO }), { userId: null, downgrade: true });
    expect(r).toMatchObject({ ok: true, plan: "brokerage", active: false, changed: false, note: "stripe" });
    expect(s.rows[0]).toMatchObject({ plan: "brokerage", planStatus: "active" });
  });
  it("a TestFlight / Sandbox purchase by a brand-new ordinary account is granted (the reviewer who signs up and buys)", async () => {
    for (const environment of ["Sandbox", "Xcode", "LocalTesting"] as const) {
      const s = memStore([{ id: USER, plan: "trial", planStatus: "trialing" }]);
      expect(await applyAppleTransaction(AGENTSHIFT, s, t({ environment, productId: AS_PRO }), { userId: USER }), environment).toMatchObject({ ok: true, plan: "pro", active: true, changed: true });
      expect(s.rows[0], environment).toMatchObject({ plan: "pro", billingSource: "apple" });
    }
  });
  it("a stale replay writes nothing at all", async () => {
    const s = memStore([{ id: USER, plan: "pro", billingSource: "apple", appleOriginalTransactionId: "2000000000", appleExpiresAt: FUTURE + DAY }]);
    const r = await applyAppleTransaction(AGENTSHIFT, s, t({ productId: AS_PRO, expiresDate: FUTURE }), { userId: null });
    expect(r).toMatchObject({ ok: true, changed: false, note: "stale" });
    expect(s.rows[0].writes).toBeUndefined();
  });
  it("routes RealShift's contractor product to the contractor account kind", async () => {
    const s = memStore([
      { id: USER, kind: "owner", plan: "starter" },
      { id: USER, kind: "contractor", plan: "invited" },
    ]);
    const r = await applyAppleTransaction(REALSHIFT, s, t({ bundleId: "com.allmanshift.realshift", productId: "com.allmanshift.realshift.contractor.pro.monthly" }), { userId: USER });
    expect(r).toMatchObject({ ok: true, plan: "pro" });
    expect(s.rows.find((x) => x.kind === "contractor")).toMatchObject({ plan: "pro", billingSource: "apple" });
    expect(s.rows.find((x) => x.kind === "owner")).toMatchObject({ plan: "starter" });
  });
  it("404s when nobody owns the transaction; 500 when the write fails", async () => {
    expect(await applyAppleTransaction(AGENTSHIFT, memStore([]), t({ appAccountToken: undefined }), { userId: null })).toMatchObject({ ok: false, status: 404 });
    const s = memStore([{ id: USER, plan: "trial" }]);
    s.write = async () => ({ error: "permission denied" });
    expect(await applyAppleTransaction(AGENTSHIFT, s, t(), { userId: USER })).toEqual({ ok: false, status: 500, error: "permission denied" });
  });
});

describe("handleAppStoreNotification (ASSN v2)", () => {
  function events(): AppleEventLog & { rows: Array<Record<string, unknown>> } {
    const rows: Array<Record<string, unknown>> = [];
    return { rows, async seen(u) { return rows.some((r) => r.notification_uuid === u); }, async record(e) { rows.push(e); } };
  }
  const notif = (notificationType: string, tx: AppleTransaction, extra: { subtype?: string; uuid?: string; environment?: string; bundleId?: string } = {}) =>
    jws({
      notificationType,
      subtype: extra.subtype,
      notificationUUID: extra.uuid ?? `${notificationType}-${Math.random()}`,
      signedDate: Date.now(),
      data: { environment: extra.environment ?? tx.environment, bundleId: extra.bundleId ?? tx.bundleId, signedTransactionInfo: jws({ ...tx, signedDate: Date.now() }) },
    });
  const deps = (rows: Row[]) => {
    const store = memStore(rows);
    const ev = events();
    return { store, ev, d: { config: AGENTSHIFT, store, events: ev, rootSha256: ROOT_FP } };
  };

  it("SUBSCRIBED → Pro billed by Apple, logged once; a retry is a duplicate", async () => {
    const { store, ev, d } = deps([{ id: USER, plan: "trial" }]);
    const p = notif("SUBSCRIBED", t({ productId: AS_PRO }), { uuid: "u-1" });
    expect(await handleAppStoreNotification(p, d)).toEqual({ status: 200, body: { ok: true, result: "pro" } });
    expect(store.rows[0]).toMatchObject({ plan: "pro", billingSource: "apple" });
    expect(ev.rows).toHaveLength(1);
    expect(ev.rows[0]).toMatchObject({ notification_uuid: "u-1", notification_type: "SUBSCRIBED", account_id: USER, product_id: AS_PRO });
    expect(await handleAppStoreNotification(p, d)).toEqual({ status: 200, body: { ok: true, duplicate: true } });
    expect(ev.rows).toHaveLength(1);
  });
  it("DID_FAIL_TO_RENEW keeps access (past due); EXPIRED ends it", async () => {
    const { store, d } = deps([{ id: USER, plan: "trial" }]);
    await handleAppStoreNotification(notif("SUBSCRIBED", t({ productId: AS_PRO })), d);
    await handleAppStoreNotification(notif("DID_FAIL_TO_RENEW", t({ productId: AS_PRO })), d);
    expect(store.rows[0]).toMatchObject({ plan: "pro", planStatus: "past_due" });
    const r = await handleAppStoreNotification(notif("EXPIRED", t({ productId: AS_PRO })), d);
    expect(r.body.result).toBe("trial:inactive");
    expect(store.rows[0]).toMatchObject({ plan: "trial", billingSource: null });
  });
  it("a Sandbox DID_RENEW is ignored for any account", async () => {
    const { store, d } = deps([{ id: USER, plan: "trial" }]);
    const r = await handleAppStoreNotification(notif("DID_RENEW", t({ environment: "Sandbox" })), d);
    expect(r.body.result).toBe("ignored:sandbox");
    expect(store.rows[0].plan).toBe("trial");
  });
  it("a TestFlight plan lapses with the sandbox subscription: Sandbox SUBSCRIBED grants an unflagged account, Sandbox EXPIRED ends it", async () => {
    const { store, d } = deps([{ id: USER, plan: "trial" }]);
    expect((await handleAppStoreNotification(notif("SUBSCRIBED", t({ environment: "Sandbox", productId: AS_PRO })), d)).body.result).toBe("pro");
    expect(store.rows[0]).toMatchObject({ plan: "pro", billingSource: "apple" });
    expect((await handleAppStoreNotification(notif("DID_RENEW", t({ environment: "Sandbox", productId: AS_PRO })), d)).body.result).toBe("ignored:sandbox");
    expect((await handleAppStoreNotification(notif("EXPIRED", t({ environment: "Sandbox", productId: AS_PRO })), d)).body.result).toBe("trial:inactive");
    expect(store.rows[0]).toMatchObject({ plan: "trial", billingSource: null });
  });
  it("auto-renew turned off is informational; another app's notification is acknowledged and ignored", async () => {
    const { store, d } = deps([{ id: USER, plan: "pro", billingSource: "apple", appleOriginalTransactionId: "2000000000" }]);
    expect((await handleAppStoreNotification(notif("DID_CHANGE_RENEWAL_STATUS", t({ productId: AS_PRO })), d)).body.result).toBe("ignored:informational");
    expect(store.rows[0].plan).toBe("pro");
    expect(await handleAppStoreNotification(notif("SUBSCRIBED", t(), { bundleId: "com.other.app" }), d)).toEqual({ status: 200, body: { ok: true, result: "other app" } });
  });
  it("400 for junk or a missing payload; 500 (Apple retries) when the write fails", async () => {
    const { store, d } = deps([{ id: USER, plan: "trial" }]);
    expect((await handleAppStoreNotification(undefined, d)).status).toBe(400);
    expect((await handleAppStoreNotification("a.b.c", d)).status).toBe(400);
    expect((await handleAppStoreNotification(jws({ notificationType: "TEST" }), d)).status).toBe(400); // no UUID
    store.write = async () => ({ error: "db down" });
    expect((await handleAppStoreNotification(notif("SUBSCRIBED", t()), d)).status).toBe(500);
  });
});

describe("verifyAndApplyTransaction (the StoreKit verify route)", () => {
  it("verifies, applies for the signed-in user, and answers 200 / 409 / 400", async () => {
    const s = memStore([{ id: USER, plan: "trial" }, { id: OTHER, plan: "trial" }]);
    const ok = await verifyAndApplyTransaction(jws({ ...t(), signedDate: Date.now() }), { config: AGENTSHIFT, store: s, userId: USER, rootSha256: ROOT_FP });
    expect(ok).toEqual({ status: 200, body: { ok: true, plan: "solo", active: true, expiresAt: "2030-01-01T00:00:00.000Z" } });
    const stolen = await verifyAndApplyTransaction(jws({ ...t(), signedDate: Date.now() }), { config: AGENTSHIFT, store: s, userId: OTHER, rootSha256: ROOT_FP });
    expect(stolen.status).toBe(409);
    expect((await verifyAndApplyTransaction("nope", { config: AGENTSHIFT, store: s, userId: USER })).status).toBe(400);
  });
});
