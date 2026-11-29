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
type AppleInterval = "month" | "year";
/** One App Store Connect product id → what it grants. */
interface AppleProductConfig {
    /** The plan key the product grants (must be in plans.order). */
    plan: string;
    interval?: AppleInterval;
    /**
     * Which account kind holds it, for products with more than one billable profile
     * (RealShift: "owner" | "contractor"). Defaults to "account".
     */
    kind?: string;
}
type StripeConflictPolicy = 
/** AgentShift: an active Apple purchase on a Stripe-billed account is refused (409; ask Apple for a refund). Never double-bills. */
"refuse"
/** FundShift fix/iap: raise the plan when Apple's tier is higher, otherwise keep Stripe's. */
 | "raise-only";
interface PlatformConfigInput {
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
        limits?: Record<string, {
            limit: number;
            windowMs: number;
        }>;
        /** Applied to a name that is not in `limits`, so a typo never disables limiting. */
        defaultLimit?: {
            limit: number;
            windowMs: number;
        };
    };
    errors?: {
        /** Client error ingest route. Default "/api/observability/report". */
        endpoint?: string;
    };
}
interface ShellNames {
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
interface PlatformConfig {
    readonly product: Readonly<{
        name: string;
        slug: string;
    }>;
    readonly shell: Readonly<ShellNames>;
    readonly hosts: Readonly<{
        canonical: string;
        allowed: readonly string[];
        previewSuffixes: readonly string[];
    }>;
    readonly supportEmail: string;
    readonly plans: Readonly<{
        order: readonly string[];
        baseline: string;
    }> | null;
    readonly apple: Readonly<{
        bundleId: string;
        products: Readonly<Record<string, Readonly<Required<AppleProductConfig>>>>;
        onStripeBilled: StripeConflictPolicy;
    }> | null;
    readonly rateLimit: Readonly<{
        limits: Readonly<Record<string, Readonly<{
            limit: number;
            windowMs: number;
        }>>>;
        defaultLimit: Readonly<{
            limit: number;
            windowMs: number;
        }>;
    }>;
    readonly errors: Readonly<{
        endpoint: string;
    }>;
    /** Marker so helpers can tell a validated config from a raw object. */
    readonly __platform: true;
}
declare class PlatformConfigError extends Error {
    readonly problems: string[];
    constructor(problems: string[]);
}
/** Every problem with a raw config, or [] when it is valid. Pure; conformance reuses it. */
declare function validatePlatformConfig(input: unknown): string[];
/** The derived bridge/flag names for a prefix ("rs" → rs:subscribe, __RS_IAP, __rsSpeech …). */
declare function shellNames(s: PlatformConfigInput["shell"]): ShellNames;
/** Validate and freeze a product's platform config. Throws PlatformConfigError listing every problem. */
declare function definePlatform(input: PlatformConfigInput): PlatformConfig;
/** Rank of a plan on the ladder (-1 when unknown: an unknown plan never outranks a grant). */
declare function planRank(config: Pick<PlatformConfig, "plans">, plan: string | null | undefined): number;

export { type AppleInterval, type AppleProductConfig, type PlatformConfig, PlatformConfigError, type PlatformConfigInput, type ShellNames, type StripeConflictPolicy, definePlatform, planRank, shellNames, validatePlatformConfig };
