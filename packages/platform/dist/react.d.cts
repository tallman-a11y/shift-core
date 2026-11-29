/**
 * Store-shell detection (App Store 3.1.1 / 3.1.3(f), Play payments policy).
 *
 * Source: AgentShift origin/main src/lib/native-shell.ts (97fca41), the most advanced of
 * the three copies: RealShift apps/web/lib/shell.ts (83a8593) + the real Firefox-iOS
 * casing "FxiOS" (RealShift only matched "FxIOS", so Firefox on iOS read as the shell)
 * + a `document` guard. FundShift's configurable <html> attribute (data-native-shell)
 * is a config field. SHELL_APP_RULE is RealShift 3fbf9d0 (shared by /api/chat and
 * /api/companion), built from the product name.
 *
 * Every Shift iPad/iPhone app IS the product's web canvas inside a WKWebView, so every
 * price, plan, "upgrade" and Stripe surface the web renders is rendered inside the App
 * Store build too (RealShift 1.1.0 rejection, 2026-10-07, Guideline 3.1.1). Inside the
 * shell nothing may sell, quote a price, name a plan or tier, mention billing,
 * subscriptions or Stripe, or say where anything can be bought. Not even "on the web".
 *
 * Tells, any one is enough:
 *   1. The native shell appends "<Product>App/<ver>" to the WebView UA.
 *   2. The native app sends `x-shift-shell` on every API call.
 *   3. A page opened from the app with ?shell=1 gets the `<xx>_shell` cookie (proxy).
 *   4. Apple WebViews never carry the "Safari/" token (Safari and every real browser
 *      do); Android WebViews carry "; wv)".
 *
 * ⛔ Never match /iPad|iPhone/ to detect the shell: iPadOS WKWebView presents a
 * MACINTOSH UA (Apple WebView law #1), and a real iPhone Safari is not the app.
 *
 * Pure and framework-free: works in a Next route handler, the Next proxy (edge), a
 * plain Node server and the browser.
 */

interface Shell {
    /** The product's UA token, e.g. "RealShiftApp". */
    readonly uaToken: string;
    readonly header: string;
    readonly cookie: string;
    readonly attr: string;
    /** The strict contract the native app guarantees: "<token>/<ver>" in the UA. */
    isNativeShellUA(ua: string | null | undefined): boolean;
    /** Every UA tell: the token, an Android WebView, or an Apple WebView. */
    isShellUA(ua: string | null | undefined): boolean;
    /** Request-level tell for route handlers, the proxy and plain Node servers: header, UA, or cookie. */
    isShellRequest(h: Headers | {
        get(name: string): string | null;
    }, cookie?: string | null): boolean;
    /** Client-side tell. Safe to call during render on the server (returns false). */
    detectShellClient(): boolean;
    /** Inline pre-hydration script: stamps <html {attr}="1"> so CSS and client code agree before first paint. */
    readonly stampScript: string;
    /** System block pushed LAST on every model call made from inside the shell. */
    readonly appRule: string;
}

/**
 * Native bridges, web half: the sign-out handshake and the in-app purchase door.
 *
 * Sources:
 *   - Sign-out: AgentShift origin/main src/lib/native-sign-out.ts (97fca41) — tells the
 *     app first, then signs THIS session out with scope "local" and returns whether the
 *     app was told. RealShift apps/web/lib/nativeSignOut.ts (83a8593) still signs out
 *     with the default GLOBAL scope (revokes the native refresh token too, and lets the
 *     public sample account sign a reviewer out from a stranger's browser).
 *   - IAP: AgentShift src/lib/native-iap.ts (try/catch around postMessage, the
 *     PLAN_REQUIRED_EVENT a 402 raises, nativePlanFor limited to what the app sells),
 *     RealShift/FundShift lib/nativeIap.ts. The message carries BOTH `tier` (RealShift /
 *     FundShift mobile read it) and `plan` (AgentShift mobile reads it), so one web
 *     package speaks to every shipped binary.
 *
 * Protocol (the mobile half lives in each product's Expo app; @allshift/shell later):
 *   page → app   {type:"<pre>:signout"}
 *   page → app   {type:"<pre>:subscribe", tier, plan}
 *   app  → page  window.__<PRE>_IAP = true   (injected before load, only in binaries with StoreKit)
 *
 * Client-safe; every call is a no-op on the server and in a browser.
 */

/** Anything with `auth.signOut(opts?)` — a Supabase client, or a stand-in. */
interface SignOutClient {
    auth: {
        signOut(opts?: {
            scope?: "global" | "local" | "others";
        }): Promise<unknown>;
    };
}
interface Bridges {
    readonly signOutMessage: string;
    readonly iapMessage: string;
    /** Tell the app to sign its native session out and show the native login. */
    notifyShellSignOut(): boolean;
    /**
     * Sign out of this session, telling the app first when we are inside it. Returns true
     * when the app was told — the caller should then skip its own navigation (the app is
     * replacing the WebView with the native login). Never throws.
     */
    signOutEverywhere(client: SignOutClient, opts?: {
        scope?: "local" | "global";
    }): Promise<boolean>;
    /** The app injected the IAP flag AND the WebView bridge exists. */
    nativeIapAvailable(): boolean;
    /** Ask the app to open its subscription screen (App Review 3.1.1: through Apple, never a web checkout). */
    openNativeSubscribe(plan?: string | null): boolean;
    /** The plan an upgrade prompt should highlight, limited to what the app sells (config.apple.products). */
    nativePlanFor(plan: string | null | undefined): string | null;
    /** Tell the page a plan gate was hit (no-op outside the iOS app's IAP binaries). */
    announcePlanRequired(plan?: string | null): void;
}

/**
 * Speech, web half: the native recognizer bridge, the engine order, and the
 * never-transcribe-silence gates.
 *
 * Sources:
 *   - Native bridge: RealShift apps/web/lib/nativeSpeech.ts (83a8593) = AgentShift
 *     src/lib/native-speech.ts (identical logic; prefix and flags now come from config).
 *   - Engine order native → server → Web Speech: RealShift components/app/ChatInput.tsx
 *     and ShiftCompanion.tsx (`useBridge ? native : useShim ? server : new SR()`), made a
 *     pure function so every product picks the same engine.
 *   - preferServerRecognition: RealShift lib/serverRecognition.ts — Apple WebView law #2:
 *     webkitSpeechRecognition EXISTS in WKWebView but the service behind it is Safari-only
 *     (a decoy), and iPadOS WebViews masquerade as a Mac.
 *   - shouldTranscribe / cleanTranscript: AgentShift src/lib/server-recognition.ts +
 *     src/lib/transcript.ts (RealShift 7c6afd3's rule). FundShift's transcribe silence
 *     guard is still in progress on its fix wave; it should import these.
 *
 * Protocol (the app half is each product's mobile lib/speechBridge.ts):
 *   page → app   {type:"<pre>:speech", action:"start", id, lang, interimResults, continuous}
 *                {type:"<pre>:speech", action:"stop"|"abort"|"permission", id}
 *   app → page   window.__<pre>Speech({kind:"start"|"result"|"end"|"error"|"permission", ...})
 *
 * Client-safe; no-ops on the server.
 */

type ResultAlt = {
    transcript: string;
    confidence: number;
};
type Result = {
    isFinal: boolean;
    0: ResultAlt;
    length: number;
};
type NativeResultEvent = {
    resultIndex: number;
    results: Result[];
};
type NativeErrorEvent = {
    error: string;
    message?: string;
};
/** The Web Speech surface callers already use; native and server recognizers both implement it. */
interface SpeechRecognitionLike {
    continuous: boolean;
    interimResults: boolean;
    lang: string;
    maxAlternatives: number;
    onresult: ((e: NativeResultEvent) => void) | null;
    onerror: ((e: NativeErrorEvent) => void) | null;
    onend: (() => void) | null;
    onstart: (() => void) | null;
    start(): void;
    stop(): void;
    abort(): void;
}
interface NativeSpeech {
    readonly message: string;
    /** The app injected the flag and can carry messages: the native recognizer is usable. */
    available(): boolean;
    /** Ask the app for microphone + speech permission (shows the iOS prompts on first use). */
    requestPermission(timeoutMs?: number): Promise<boolean>;
    /** A SpeechRecognition-shaped recognizer backed by the app. */
    createRecognition(): SpeechRecognitionLike;
}

/** True inside the iOS/Android store shell (commerce-free render). False on the server and in every browser. */
declare function useShell(shell: Pick<Shell, "detectShellClient">): boolean;
/** True inside an iOS app binary that offers StoreKit purchases, once hydrated. */
declare function useNativeIap(bridges: Pick<Bridges, "nativeIapAvailable">): boolean;
/** True when the app's native recognizer is usable from this page. */
declare function useNativeSpeech(speech: Pick<NativeSpeech, "available">): boolean;

export { useNativeIap, useNativeSpeech, useShell };
