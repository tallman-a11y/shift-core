import { PlatformConfig } from './config.cjs';

declare const APPLE_ROOT_G3_SHA256 = "63:34:3A:BF:B8:9A:6A:03:EB:B5:7E:9B:3F:5F:A7:BE:7C:4F:5C:75:6F:30:17:B3:A8:C4:88:C3:65:3E:91:79";
declare class AppleJwsError extends Error {
    constructor(message: string);
}
/**
 * Verify an Apple-signed JWS (StoreKit 2 transaction, renewal info, or an App Store
 * Server Notification v2) and return its payload. The x5c header carries leaf → Apple
 * WWDR intermediate → Apple Root CA G3; the chain is checked against the PINNED root
 * fingerprint, Apple's marker OIDs, the validity window at signedDate, and the ES256
 * signature. Throws AppleJwsError when it isn't Apple's. `rootSha256` is for tests only.
 */
declare function verifyAppleJws<T = Record<string, unknown>>(jws: unknown, opts?: {
    rootSha256?: string;
}): T;
type AppleEnvironment = "Production" | "Sandbox" | "Xcode" | "LocalTesting";
/** The fields of a JWSTransactionDecodedPayload the family uses. */
interface AppleTransaction {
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
interface AppleRenewalInfo {
    originalTransactionId: string;
    autoRenewProductId?: string;
    autoRenewStatus?: 0 | 1;
    expirationIntent?: number;
    gracePeriodExpiresDate?: number;
    isInBillingRetryPeriod?: boolean;
    environment?: AppleEnvironment;
}
/** The decoded App Store Server Notification v2 envelope. */
interface AppleNotification {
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
declare function isTestEnvironment(environment: string | null | undefined): boolean;
/** StoreKit's appAccountToken is the account id the app passed at purchase (lower-cased), or null. */
declare function tokenAccountId(tx: Pick<AppleTransaction, "appAccountToken">): string | null;
/** The transaction is over: expired, revoked or refunded. */
declare function transactionEnded(tx: Pick<AppleTransaction, "expiresDate" | "revocationDate">, now?: number): boolean;
/** A comma-separated env list of review/test account emails or ids (FundShift's APPLE_IAP_REVIEW_ACCOUNTS). */
declare function isFlaggedReviewAccount(user: {
    id?: string | null;
    email?: string | null;
}, list: string | null | undefined): boolean;
type OwnerDecision = {
    ok: true;
    accountId: string;
} | {
    ok: false;
    status: 404 | 409;
    error: string;
};
/**
 * Who this subscription belongs to: the account already linked to the original
 * transaction, else StoreKit's appAccountToken, else the signed-in caller. When a
 * caller is signed in and the subscription is someone else's → 409. Never re-bound.
 */
declare function resolveSubscriptionOwner(input: {
    linkedAccountId: string | null;
    tokenAccountId: string | null;
    userId: string | null;
}, productName?: string): OwnerDecision;
/** Everything the decisions read about an account. Products map their columns into this. */
interface AppleAccountState {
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
type PurchaseBlock = "demo" | "founder" | "external" | "seat" | "managed";
type Cfg = Pick<PlatformConfig, "plans" | "apple" | "product">;
/** Stripe is billing a live plan right now (the web checkout owns it). */
declare function isStripeBilled(config: Cfg, a: AppleAccountState): boolean;
/**
 * Why this account must not buy an App Store subscription, or null when it may
 * (AgentShift purchaseBlock). Never double-bill: a Stripe plan, a seat, or a hand-set
 * plan is paid for elsewhere and is never sold a second time in the app.
 */
declare function purchaseBlock(config: Cfg, a: AppleAccountState): PurchaseBlock | null;
type AppleDecision = {
    kind: "refuse";
    status: number;
    error: string;
}
/** Record the Apple ids only; the plan is not Apple's to change. */
 | {
    kind: "record";
    reason: "founder" | "stale" | "not-apple" | "stripe" | "higher-plan" | "seat";
} | {
    kind: "grant";
    plan: string;
    planStatus: "active" | "past_due";
}
/** The Apple-set plan ended: back to the baseline plan. */
 | {
    kind: "end";
    plan: string;
};
interface DecideInput {
    product: {
        plan: string;
        kind?: string;
    };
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
declare function decideAppleGrant(config: Cfg, a: AppleAccountState, input: DecideInput): AppleDecision;
/** Subscription is over: back to the baseline plan. */
declare const ENDED_NOTIFICATIONS: ReadonlySet<string>;
/** Notices that don't change access today. */
declare const INFORMATIONAL_NOTIFICATIONS: ReadonlySet<string>;
type NotificationPlan = {
    action: "ignore";
    reason: "informational" | "sandbox";
} | {
    action: "apply";
    downgrade: boolean;
    pastDue: boolean;
};
/**
 * What a notification does (RealShift api/billing/apple/notifications).
 *  - Sandbox DID_RENEW is never re-applied (sandbox subscriptions renew every few
 *    minutes; re-applying kept flipping RealShift's reset review account back to Pro).
 *  - A Sandbox END (EXPIRED / REFUND / REVOKE) always applies, so a TestFlight plan
 *    lapses with the sandbox subscription. It can only lower a plan Apple set.
 *  - Every other Sandbox notice applies like a production one, for any account.
 *  - DID_FAIL_TO_RENEW keeps access (billing retry); pastDue is true outside the grace period.
 */
declare function planNotification(n: {
    notificationType: string;
    subtype?: string;
    environment?: string | null;
}): NotificationPlan;
/** The Apple columns every product records on the account row. */
interface AppleIds {
    apple_original_transaction_id: string;
    apple_product_id: string;
    apple_expires_at: string | null;
    apple_environment: string | null;
}
/** The product's persistence for IAP. `kind` is the product's account kind (config.apple.products[id].kind). */
interface AppleIapStore {
    /** The account already linked to this original transaction, or null. */
    findByOriginalTransaction(originalTransactionId: string, kind: string): Promise<string | null>;
    /** The account's billing state, or null when there is no such account of this kind. */
    loadAccount(accountId: string, kind: string): Promise<AppleAccountState | null>;
    /** Persist: always the Apple ids; plus the plan change when decision is grant / end. */
    write(accountId: string, kind: string, change: {
        apple: AppleIds;
        decision: AppleDecision;
    }): Promise<{
        error?: string | null;
    } | void>;
}
type ApplyResult = {
    ok: true;
    accountId: string;
    plan: string;
    active: boolean;
    changed: boolean;
    expiresAt: string | null;
    note?: string;
} | {
    ok: false;
    status: number;
    error: string;
};
/**
 * Apply a verified transaction to the account it belongs to.
 *  - userId: the signed-in user (verify route) or null (server notification).
 *  - downgrade: true for EXPIRED / REFUND / REVOKE style notifications.
 *  - pastDue: billing retry outside the grace period.
 */
declare function applyAppleTransaction(config: Cfg, store: AppleIapStore, tx: AppleTransaction, opts: {
    userId: string | null;
    downgrade?: boolean;
    pastDue?: boolean;
    now?: number;
}): Promise<ApplyResult>;
/** Idempotency log for notifications (apple_iap_events, keyed by notification_uuid). */
interface AppleEventLog {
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
interface NotificationDeps {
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
declare function handleAppStoreNotification(signedPayload: unknown, deps: NotificationDeps): Promise<{
    status: number;
    body: Record<string, unknown>;
}>;
/** The StoreKit verify route (POST /api/iap/verify): the signed-in user posts a transaction JWS. */
declare function verifyAndApplyTransaction(signedTransaction: unknown, deps: {
    config: Cfg;
    store: AppleIapStore;
    userId: string;
    rootSha256?: string;
}): Promise<{
    status: number;
    body: Record<string, unknown>;
}>;

export { APPLE_ROOT_G3_SHA256, type AppleAccountState, type AppleDecision, type AppleEnvironment, type AppleEventLog, type AppleIapStore, type AppleIds, AppleJwsError, type AppleNotification, type AppleRenewalInfo, type AppleTransaction, type ApplyResult, type DecideInput, ENDED_NOTIFICATIONS, INFORMATIONAL_NOTIFICATIONS, type NotificationDeps, type NotificationPlan, type OwnerDecision, type PurchaseBlock, applyAppleTransaction, decideAppleGrant, handleAppStoreNotification, isFlaggedReviewAccount, isStripeBilled, isTestEnvironment, planNotification, purchaseBlock, resolveSubscriptionOwner, tokenAccountId, transactionEnded, verifyAndApplyTransaction, verifyAppleJws };
