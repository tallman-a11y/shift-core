/**
 * The App Review configuration checklist as data + a pure checker. No React Native:
 * run it from an app's tests (node / vitest) or from @allshift/conformance.
 *
 * Sources: AgentShift build2/mobile lib/reviewConfig.test.ts (generalised), the family
 * store-shell standard (memory feedback_shift_store_shell_standard #6: purpose strings
 * for every capability the WebView can reach, or ASC rejects the upload), RealShift
 * main app.json / eas.json (approved 1.1.0, 1.1.1 with the Android submit profile).
 */
export type Capability = "microphone" | "speech" | "camera" | "photos" | "photosAdd" | "location" | "faceId";
/** Info.plist purpose-string key for each capability. */
export declare const PURPOSE_KEYS: Record<Capability, string>;
/** Default purpose strings: "<Product>" is substituted. Specific beats generic — edit per app. */
export declare const DEFAULT_PURPOSE_COPY: Record<Capability, string>;
/** What a canvas shell can reach: the mic + recognizer (Hey Shift, speech bridge) and WebView file inputs. */
export declare const CANVAS_SHELL_CAPABILITIES: Capability[];
/** Native modules (app.json plugins) per shell feature. */
export declare const FEATURE_PLUGINS: {
    readonly canvas: string[];
    readonly iap: readonly ["expo-iap"];
    readonly speech: readonly ["expo-speech-recognition"];
    readonly push: readonly ["expo-notifications"];
    readonly updates: string[];
    readonly router: readonly ["expo-router"];
};
export type ShellFeature = keyof typeof FEATURE_PLUGINS;
export type AppConfigInput = {
    /** app.json `expo` object (or the resolved app.config). */
    expo: Record<string, unknown>;
    /** package.json. */
    pkg?: {
        dependencies?: Record<string, string>;
    } | null;
    /** eas.json. */
    eas?: Record<string, unknown> | null;
};
export type CheckOptions = {
    productName: string;
    features: ShellFeature[];
    capabilities?: Capability[];
    /** IAP product ids the app sells: each must start with the bundle id (family convention) when bundlePrefixedSkus. */
    skus?: string[];
    bundlePrefixedSkus?: boolean;
    /** Require eas.json submit.production.android (RealShift 87e2f79). */
    androidSubmit?: boolean;
    /** Require purpose strings to name the product. Default true. */
    purposeNamesProduct?: boolean;
};
/**
 * The purpose string iOS will show for a capability: Info.plist, else the plugin that
 * writes it (expo-speech-recognition, expo-image-picker, expo-audio, expo-location).
 */
export declare function purposeString(expo: Record<string, unknown>, cap: Capability): string | null;
/** Every problem App Review / App Store Connect would trip on, as plain sentences. Empty = pass. */
export declare function checkAppConfig(app: AppConfigInput, opts: CheckOptions): string[];
