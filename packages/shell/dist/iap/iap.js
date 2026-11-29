/**
 * Apple In-App Purchase subscriptions (App Review 3.1.1), one instance per app.
 *
 * Flow: requestPurchase (appAccountToken = the user id) → StoreKit emits the transaction
 * → POST its JWS to iap.verifyPath, which sets the plan → ONLY on a 2xx finishTransaction.
 * Unfinished transactions replay at every launch, so a failed verify retries by itself.
 *
 * expo-iap's native module only exists in binaries built with it. JS can reach an older
 * binary by OTA (same runtime version), so the module loads lazily and only when the
 * native side is present; otherwise IAP is off and the canvas keeps its neutral wording.
 *
 * Sources: RealShift main apps/mobile/lib/iap.ts (approved 11/24; iapReady from the 11/06
 * 2.1(b) rejection: never fetch products before initConnection resolves), FundShift
 * fix/review c5548fa8 (finish only after a 2xx; ensureStarted from any surface),
 * AgentShift build2/mobile (fetchPlanStatus).
 */
import { DeviceEventEmitter, Platform } from "react-native";
import { requireOptionalNativeModule } from "expo";
import { shellHeaders } from "../http.js";
import { PlansLoadError } from "./errors.js";
import { settleAction } from "./plans.js";
let mod;
/** expo-iap, or null when this binary has no IAP (Android, Expo Go, pre-IAP builds). */
export function iapModule() {
    if (mod !== undefined)
        return mod;
    mod = null;
    if (Platform.OS !== "ios")
        return mod;
    try {
        if (requireOptionalNativeModule("ExpoIap")) {
            // eslint-disable-next-line @typescript-eslint/no-require-imports
            mod = require("expo-iap");
        }
    }
    catch {
        mod = null;
    }
    return mod;
}
export const iapAvailable = () => iapModule() !== null;
const instances = new WeakMap();
/**
 * The app's IAP instance for this shell config. Memoised: the root layout, the canvas
 * and the subscribe screen all get the SAME connection and listeners, so a replayed
 * transaction is settled once, never twice.
 */
export function createIap(shell) {
    let api = instances.get(shell);
    if (!api) {
        api = build(shell);
        instances.set(shell, api);
    }
    return api;
}
function build(shell) {
    const cfg = shell.iap;
    const name = shell.productName;
    const emit = (e) => DeviceEventEmitter.emit(shell.bridge.iapEvent, e);
    async function headers(json) {
        const token = await shell.auth.getAccessToken().catch(() => null);
        return shellHeaders(shell, Platform.OS, token, json);
    }
    /** Send one transaction to the server; finish it only once the server applied it. */
    async function settle(p) {
        const m = iapModule();
        // StoreKit 2: purchaseToken is the transaction's JWS (signedTransaction).
        if (!m || !cfg || !p.purchaseToken)
            return;
        let res;
        try {
            res = await fetch(`${shell.apiUrl}${cfg.verifyPath}`, {
                method: "POST",
                headers: await headers(true),
                body: JSON.stringify({ signedTransaction: p.purchaseToken }),
            });
        }
        catch {
            emit({ status: "error", message: `Couldn't reach ${name}. Your purchase is safe and will finish next time you open the app.` });
            return; // not finished → StoreKit replays it
        }
        const data = (await res.json().catch(() => ({})));
        const action = settleAction(res.status);
        if (action === "finish") {
            await m.finishTransaction({ purchase: p, isConsumable: false }).catch(() => undefined);
            emit({ status: "ok", plan: data.plan ?? data.tier ?? "" });
            return;
        }
        if (res.status === 401)
            return; // signed out: keep it for the next session, say nothing
        if (action === "finish-refused")
            await m.finishTransaction({ purchase: p, isConsumable: false }).catch(() => undefined);
        emit({ status: "error", message: data.error ?? "The purchase couldn't be applied to your account." });
    }
    let started = false;
    let connection = null;
    let subs = [];
    /** The App Store connection, started once and awaited by load / buy / restore. A failed connection retries next call. */
    function iapReady() {
        const m = iapModule();
        if (!m || !cfg)
            return Promise.resolve(false);
        if (!connection) {
            connection = m.initConnection().then((ok) => ok !== false, () => { connection = null; return false; });
        }
        return connection;
    }
    /**
     * Connect and listen, once for the app's lifetime. Safe to call from every surface
     * (root layout, canvas, subscribe screen): whichever mounts first settles any
     * transaction StoreKit replays. Never torn down by a screen.
     */
    function ensureStarted() {
        start();
    }
    /**
     * Root-layout form (RealShift / AgentShift `useEffect(() => startIap(), [])`): returns a
     * disposer that stops the listeners only if THIS call started them. Child screens' effects
     * run first, so in practice the listeners live for the app's lifetime.
     */
    function startIap() {
        return start();
    }
    function start() {
        const m = iapModule();
        if (!m || !cfg || started)
            return () => undefined;
        started = true;
        void iapReady().then((ok) => {
            if (!ok) {
                started = false;
                return;
            }
            subs.push(m.purchaseUpdatedListener((p) => void settle(p)));
            subs.push(m.purchaseErrorListener((err) => {
                if (String(err.code) === "user-cancelled")
                    emit({ status: "cancelled" });
                else
                    emit({ status: "error", message: err.message || "The purchase didn't go through." });
            }));
        });
        return () => {
            subs.forEach((s) => { try {
                s.remove();
            }
            catch { /* gone */ } });
            subs = [];
            started = false;
        };
    }
    /** The subscriptions the App Store will sell here, keyed by product id. Throws PlansLoadError, never resolves empty. */
    async function loadPlans(group) {
        const m = iapModule();
        if (!m || !cfg)
            return {};
        if (!(await iapReady())) {
            throw new PlansLoadError("no-connection", "Couldn't connect to the App Store. Check your connection and try again.");
        }
        const skus = cfg.plans.filter((p) => !group || (p.group ?? null) === group).map((p) => p.sku);
        let list;
        try {
            list = ((await m.fetchProducts({ skus, type: "subs" })) ?? []);
        }
        catch (e) {
            throw new PlansLoadError("store-error", e instanceof Error && e.message ? e.message : "The App Store didn't respond. Try again in a moment.");
        }
        if (list.length === 0) {
            throw new PlansLoadError("no-products", `The App Store returned no subscriptions for ${name} right now. Try again in a moment.`);
        }
        return Object.fromEntries(list.map((p) => [p.id, p]));
    }
    async function buy(sku) {
        const m = iapModule();
        if (!m || !cfg)
            throw new Error("In-app purchase isn't available on this device.");
        if (!(await iapReady()))
            throw new Error("Couldn't connect to the App Store. Check your connection and try again.");
        ensureStarted();
        const userId = await shell.auth.getUserId();
        if (!userId)
            throw new Error("Sign in first.");
        // The result arrives through purchaseUpdatedListener → settle().
        await m.requestPurchase({ request: { apple: { sku, appAccountToken: userId } }, type: "subs" });
    }
    /** Restore Purchases (required by App Review): re-apply every active subscription. */
    async function restore() {
        const m = iapModule();
        if (!m || !cfg)
            return 0;
        if (!(await iapReady()))
            throw new Error("Couldn't connect to the App Store. Check your connection and try again.");
        await m.restorePurchases().catch(() => undefined);
        const purchases = await m.getAvailablePurchases();
        for (const p of purchases)
            await settle(p);
        return purchases.length;
    }
    async function manageSubscriptions() {
        await iapModule()?.deepLinkToSubscriptions();
    }
    /** iap.statusPath (AgentShift /api/iap/status) → CurrentPlan, or null when unreachable / not configured. */
    async function fetchPlanStatus() {
        if (!cfg?.statusPath)
            return null;
        try {
            const res = await fetch(`${shell.apiUrl}${cfg.statusPath}`, { headers: await headers(false) });
            if (!res.ok)
                return null;
            const s = (await res.json());
            return {
                plan: s.plan ?? "trial",
                label: s.planLabel ?? null,
                apple: !!s.apple,
                external: false,
                appleProductId: s.appleProductId ?? null,
                blocked: s.message ?? null,
            };
        }
        catch {
            return null;
        }
    }
    return {
        iapReady,
        ensureStarted,
        startIap,
        loadPlans,
        buy,
        restore,
        manageSubscriptions,
        fetchPlanStatus,
        eventName: shell.bridge.iapEvent,
    };
}
