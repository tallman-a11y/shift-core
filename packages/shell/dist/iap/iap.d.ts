import type { ProductSubscription } from "expo-iap";
import type { ShellConfig } from "../config.js";
import { type CurrentPlan } from "./plans.js";
export type IapEvent = {
    status: "ok";
    plan: string;
} | {
    status: "error";
    message: string;
} | {
    status: "cancelled";
};
type ExpoIap = typeof import("expo-iap");
/** expo-iap, or null when this binary has no IAP (Android, Expo Go, pre-IAP builds). */
export declare function iapModule(): ExpoIap | null;
export declare const iapAvailable: () => boolean;
export type ShellIapApi = ReturnType<typeof build>;
/**
 * The app's IAP instance for this shell config. Memoised: the root layout, the canvas
 * and the subscribe screen all get the SAME connection and listeners, so a replayed
 * transaction is settled once, never twice.
 */
export declare function createIap(shell: ShellConfig): ShellIapApi;
declare function build(shell: ShellConfig): {
    iapReady: () => Promise<boolean>;
    ensureStarted: () => void;
    startIap: () => () => void;
    loadPlans: (group?: string | null) => Promise<Record<string, ProductSubscription>>;
    buy: (sku: string) => Promise<void>;
    restore: () => Promise<number>;
    manageSubscriptions: () => Promise<void>;
    fetchPlanStatus: () => Promise<CurrentPlan | null>;
    eventName: string;
};
export {};
