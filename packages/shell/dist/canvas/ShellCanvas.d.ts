/**
 * The canvas shell: the product's generative web canvas inside a WebView, signed in by a
 * one-time token (POST webSession.mintPath → { url } → the web's /auth/token → next).
 * On a tablet the canvas IS the product; on a phone too while PHONE_DUO is on.
 *
 * Hardened to the family store-shell standard. Each behaviour, with its source:
 *  - UA token `<Token>/<version>` (commerce-free web) ............ RealShift main canvas.tsx
 *  - flags injected BEFORE content loads (__<P>_IAP, __<P>_SPEECH);
 *    optionally into iframes too (canvas windows) ................ RealShift; frames: FundShift fix/review
 *  - onMessage bridge: <p>:speech / <p>:signout / <p>:subscribe /
 *    <p>:onboarded; other <p>: messages → props.onMessage ......... all three, prefix-driven
 *  - sign-out handshake + "Sign out" on the error screen; sign-out
 *    is THIS device only (scope local) ............................ AgentShift build2/mobile
 *  - mint 401 → native sign-out, never an error screen ............ RealShift 11/8
 *  - re-mint on a signed-out landing, budgeted (2/min), never on
 *    the MFA page the token sends people to on purpose ............ FundShift fix/review shellRules
 *  - re-mint (never reload) on content-process death / Android
 *    renderer gone ................................................ RealShift audit 8/19
 *  - main-frame-only HTTP / load errors ........................... RealShift
 *  - external hosts → system browser (or a browser sheet with
 *    ?shell=1); mailto/tel/sms → OS; iframes + about:/data:/blob:
 *    load in place ................................................ FundShift fix/review decideNavigation
 *  - reload on focus after the subscribe screen ................... RealShift
 *  - Android hardware back → WebView history ...................... RealShift f393c3c
 *  - top safe area (bottom optional) .............................. RealShift cc77da8; bottom: FundShift
 *  - onboarding in the canvas (next=/onboarding, <p>:onboarded,
 *    destinations; later re-mints ask for home, no reload) ........ RealShift b385a79
 *  - the token is read at mint time, so an hourly token refresh
 *    never re-mints (reloads) a live canvas ....................... FundShift fix/review
 *  - pushed-screen back bar + same-user web-session reuse ......... AgentShift build2/mobile
 *  - no WebView native module (old binary reached by OTA) →
 *    "update the app" instead of a red screen ..................... RealShift build-16 safety
 */
import { type ReactNode } from "react";
import { type Edge } from "react-native-safe-area-context";
import type { ShellConfig } from "../config.js";
export type MintHookResult = "handled" | void;
export type ShellCanvasProps = {
    shell: ShellConfig;
    /** The route to open. Default: the screen's `next` search param, else webSession.homePath. */
    next?: string;
    /**
     * Opened as a pushed screen over native tabs: shows a back bar and may reuse the same
     * user's web session for 50 minutes instead of minting (AgentShift). Default false.
     */
    pushed?: boolean;
    /** Title in the pushed back bar. Default "Canvas". */
    title?: string;
    /** Replace the pushed back bar with your own header (FundShift page mode). */
    header?: ReactNode;
    /** Safe-area edges. Default ["top"] (RealShift); FundShift uses ["top", "bottom"]. */
    safeAreaEdges?: Edge[];
    /** Inject the flags into iframes too (canvas windows that are iframes). Default false. */
    injectIntoFrames?: boolean;
    /** Extra JS appended to the injected flags. */
    injectedJavaScript?: string;
    /**
     * A non-401 mint answer the product handles itself (AgentShift 403 not_agent →
     * /not-agent; FundShift { role: "borrower" } → sign out). Return "handled" to stop.
     */
    onMintResponse?: (status: number, body: unknown, ctx: {
        signOut: () => void;
    }) => MintHookResult | Promise<MintHookResult>;
    /** Onboarding finished (the wizard's message, or a destination after the wizard). */
    onOnboarded?: (landing: string) => void;
    /** Bridge messages with our prefix the shell doesn't handle. */
    onMessage?: (type: string, msg: Record<string, unknown>) => void;
    /**
     * Called before the shell's navigation decision for app-host loads. Return false to
     * block the load (e.g. FundShift page mode rewrites /dashboard links to ?embed=1).
     */
    interceptNavigation?: (req: {
        url: string;
        isTopFrame?: boolean;
    }, inject: (js: string) => void) => boolean | void;
    /** Telemetry sink ("canvas_error", "onboarding_done"). */
    report?: (event: string, meta?: Record<string, unknown>) => void;
    /** Extra WebView props (merged last). */
    webViewProps?: Record<string, unknown>;
};
export declare function ShellCanvas(props: ShellCanvasProps): import("react/jsx-runtime").JSX.Element;
export default ShellCanvas;
