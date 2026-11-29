import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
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
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, BackHandler, Linking, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import Constants from "expo-constants";
import { shellUserAgent } from "../config.js";
import { shellHeaders } from "../http.js";
import { canReuseWebSession, canvasNext, classifyNavigation, createOnboardingTracker, createRemintBudget, decideNavigation, injectedFlagsJs, isAppHost, mintOutcome, parseShellMessage, withShellParam, } from "../rules.js";
import { iapAvailable, createIap } from "../iap/iap.js";
import { createSpeechBridge, speechBridgeAvailable } from "../speech/bridge.js";
// react-native-webview's NATIVE module ships only in binaries built with it. An OTA can
// reach an older binary, so resolve it defensively (RealShift build-16 safety).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let WebViewComp = null;
try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    WebViewComp = require("react-native-webview").WebView;
}
catch {
    WebViewComp = null;
}
// The last successful mint in this app process (canReuseWebSession). Module scope on
// purpose: it outlives one canvas screen, never an app launch.
let lastMint = null;
export function ShellCanvas(props) {
    const { shell } = props;
    const C = shell.theme;
    const router = useRouter();
    // Callbacks from props are read through hookRef, so an inline arrow never re-creates
    // mintSession (which would re-mint on every render).
    const hookRef = useRef(props);
    hookRef.current = props;
    const params = useLocalSearchParams();
    const home = shell.webSession.homePath;
    const paramNext = canvasNext(props.next ?? params.next, home);
    const pushed = !!props.pushed;
    const report = useCallback((event, meta) => hookRef.current.report?.(event, meta), []);
    // The hint each mint sends lives in a ref, so finishing onboarding (which moves it to
    // home) never re-mints by itself; a NEW `next` still does (RealShift).
    const nextRef = useRef(paramNext);
    const lastParamNext = useRef(paramNext);
    const onboarding = useRef(createOnboardingTracker(shell.onboarding));
    const [url, setUrl] = useState(null);
    const [error, setError] = useState(null);
    const minting = useRef(false);
    const leaving = useRef(false);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const webRef = useRef(null);
    const canGoBackRef = useRef(false);
    const subscribing = useRef(false);
    const remints = useRef(createRemintBudget(shell.webSession.remintBudget.max, shell.webSession.remintBudget.windowMs));
    const iapOn = !!shell.iap && iapAvailable();
    // Connect + listen for the app lifetime; never torn down by this screen.
    useEffect(() => { if (iapOn)
        createIap(shell).ensureStarted(); }, [iapOn, shell]);
    // Native speech bridge: the canvas drives the on-device recognizer via postMessage.
    const speech = useRef(null);
    const speechOn = speechBridgeAvailable();
    useEffect(() => {
        if (!speechOn)
            return;
        const bridge = createSpeechBridge(shell, (js) => webRef.current?.injectJavaScript?.(js));
        speech.current = bridge;
        return () => { bridge.dispose(); speech.current = null; };
    }, [speechOn, shell]);
    // Back from the subscribe screen: reload so the canvas shows the new plan.
    useFocusEffect(useCallback(() => {
        if (subscribing.current) {
            subscribing.current = false;
            webRef.current?.reload?.();
        }
    }, []));
    // Android hardware back: the canvas's own history first, then the default.
    // Focus-scoped, so a modal on top keeps its own back.
    useFocusEffect(useCallback(() => {
        if (Platform.OS !== "android")
            return undefined;
        const sub = BackHandler.addEventListener("hardwareBackPress", () => {
            if (canGoBackRef.current && webRef.current?.goBack) {
                webRef.current.goBack();
                return true;
            }
            return false;
        });
        return () => sub.remove();
    }, []));
    // The web signed out (<p>:signout) or the native session is dead (mint 401): the user
    // asked to leave, not to see an error. This device only.
    const signOutToLogin = useCallback(() => {
        if (leaving.current)
            return;
        leaving.current = true;
        lastMint = null;
        speech.current?.dispose();
        void shell.auth.signOutLocal().catch(() => undefined).finally(() => {
            router.replace(shell.routes.login);
        });
    }, [router, shell]);
    const markOnboarded = useCallback((landing) => {
        nextRef.current = shell.onboarding?.doneNext ?? home;
        report("onboarding_done", { landing });
        hookRef.current.onOnboarded?.(landing);
    }, [shell, home, report]);
    const mintSession = useCallback(async (opts = {}) => {
        if (minting.current || leaving.current)
            return;
        minting.current = true;
        setError(null);
        setUrl(null);
        canGoBackRef.current = false; // a fresh mint starts a fresh history
        const next = nextRef.current;
        try {
            // Read the token NOW (never a prop/state): an hourly refresh must not re-mint a live canvas.
            const [token, userId] = await Promise.all([
                shell.auth.getAccessToken().catch(() => null),
                shell.auth.getUserId().catch(() => null),
            ]);
            if (!token) {
                signOutToLogin();
                return;
            }
            if (!opts.force && pushed && canReuseWebSession(lastMint, userId, Date.now())) {
                setUrl(`${shell.apiUrl}${next}`);
                return;
            }
            const res = await fetch(`${shell.apiUrl}${shell.webSession.mintPath}`, {
                method: "POST",
                headers: shellHeaders(shell, Platform.OS, token, true),
                body: JSON.stringify({ next }),
            });
            const body = await res.json().catch(() => null);
            if (res.status !== 401 && hookRef.current.onMintResponse) {
                const r = await hookRef.current.onMintResponse(res.status, body, { signOut: signOutToLogin });
                if (r === "handled")
                    return;
            }
            const out = mintOutcome(res.status, body);
            if (out.kind === "signed-out") {
                signOutToLogin();
                return;
            }
            if (out.kind === "error")
                throw new Error(out.message);
            if (userId)
                lastMint = { userId, at: Date.now() };
            setUrl(out.url);
        }
        catch (e) {
            const message = e instanceof Error ? e.message : String(e);
            setError(message);
            report("canvas_error", { stage: "mint", message, next });
        }
        finally {
            minting.current = false;
        }
    }, [shell, pushed, signOutToLogin, report]);
    useEffect(() => { void mintSession(); }, [mintSession]);
    // Navigated here again with a different `next` while mounted: open that instead.
    useEffect(() => {
        if (paramNext === lastParamNext.current)
            return;
        lastParamNext.current = paramNext;
        nextRef.current = paramNext;
        remints.current.reset();
        void mintSession({ force: true });
    }, [paramNext, mintSession]);
    const openOutside = useCallback((target) => {
        if (/^(mailto|tel|sms):/i.test(target)) {
            void Linking.openURL(target).catch(() => undefined);
            return;
        }
        if (shell.externalLinks === "sheet") {
            const t = isAppHost(shell, target) ? withShellParam(shell, target) : target;
            try {
                // eslint-disable-next-line @typescript-eslint/no-require-imports
                const WebBrowser = require("expo-web-browser");
                WebBrowser.openBrowserAsync(t).catch(() => Linking.openURL(t).catch(() => undefined));
                return;
            }
            catch { /* fall through to the system browser */ }
            void Linking.openURL(t).catch(() => undefined);
            return;
        }
        void Linking.openURL(target).catch(() => undefined);
    }, [shell]);
    const injected = useMemo(() => injectedFlagsJs(shell, { iap: iapOn, speech: speechOn, extra: props.injectedJavaScript }), [shell, iapOn, speechOn, props.injectedJavaScript]);
    const ua = shellUserAgent(shell, Constants.expoConfig?.version);
    const s = styles(C);
    const retry = () => { remints.current.reset(); void mintSession({ force: true }); };
    const back = () => (router.canGoBack() ? router.back() : router.replace("/"));
    const bar = props.header ?? (pushed ? (_jsxs(View, { style: s.bar, children: [_jsx(Pressable, { onPress: back, hitSlop: 10, style: s.barBtn, accessibilityRole: "button", accessibilityLabel: "Back to the app", children: _jsx(Text, { style: s.backText, children: "\u2039 Back" }) }), _jsx(Text, { style: s.barTitle, numberOfLines: 1, children: props.title ?? "Canvas" }), _jsx(View, { style: s.barBtn })] })) : null);
    const edges = props.safeAreaEdges ?? ["top"];
    if (!WebViewComp) {
        return (_jsx(View, { style: s.center, children: _jsxs(Text, { style: s.errorText, children: ["The canvas needs the latest app version \u2014 update ", shell.productName, " from your app store, then reopen."] }) }));
    }
    if (error) {
        return (_jsxs(SafeAreaView, { edges: edges, style: s.web, children: [bar, _jsxs(View, { style: s.center, children: [_jsxs(Text, { style: s.errorText, children: ["Couldn't open your canvas \u2014 ", error] }), _jsx(Pressable, { onPress: retry, style: s.retry, children: _jsx(Text, { style: s.retryText, children: "Try again" }) }), _jsx(Pressable, { onPress: signOutToLogin, style: s.signOut, children: _jsx(Text, { style: s.signOutText, children: "Sign out" }) })] })] }));
    }
    if (!url) {
        return (_jsxs(SafeAreaView, { edges: edges, style: s.web, children: [bar, _jsxs(View, { style: s.center, children: [_jsx(ActivityIndicator, { size: "large", color: C.accent }), _jsx(Text, { style: s.loadingText, children: "Opening your canvas\u2026" })] })] }));
    }
    return (_jsxs(SafeAreaView, { edges: edges, style: s.web, children: [bar, _jsx(WebViewComp, { ref: webRef, source: { uri: url }, style: s.web, applicationNameForUserAgent: ua, injectedJavaScriptBeforeContentLoaded: injected, injectedJavaScriptBeforeContentLoadedForMainFrameOnly: !props.injectIntoFrames, 
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                onMessage: (e) => {
                    const msg = parseShellMessage(shell, e?.nativeEvent?.data);
                    if (!msg)
                        return;
                    if (msg.kind === "speech") {
                        speech.current?.handle(msg.msg);
                        return;
                    }
                    if (msg.kind === "signout") {
                        signOutToLogin();
                        return;
                    }
                    if (msg.kind === "onboarded") {
                        if (onboarding.current.onMessage())
                            markOnboarded(msg.dest ?? "message");
                        return;
                    }
                    if (msg.kind === "subscribe") {
                        if (!iapOn || !shell.iap)
                            return;
                        subscribing.current = true;
                        router.push(shell.iap.subscribeHref(msg.msg));
                        return;
                    }
                    hookRef.current.onMessage?.(msg.type, msg.msg);
                }, allowsBackForwardNavigationGestures: false, pullToRefreshEnabled: false, allowsInlineMediaPlayback: true, 
                // The shell grants autoplay (browsers don't): the web gates auto-spoken audio on the UA (WebView law #7).
                mediaPlaybackRequiresUserAction: false, mediaCapturePermissionGrantType: "grantIfSameHostElsePrompt", startInLoadingState: true, renderLoading: () => (_jsx(View, { style: [s.center, StyleSheet.absoluteFill], children: _jsx(ActivityIndicator, { size: "large", color: C.accent }) })), 
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                onShouldStartLoadWithRequest: (req) => {
                    const decision = decideNavigation(shell, req);
                    if (decision === "os" || decision === "browser") {
                        openOutside(req.url);
                        return false;
                    }
                    const hook = hookRef.current.interceptNavigation;
                    if (hook && hook(req, (js) => webRef.current?.injectJavaScript?.(js)) === false)
                        return false;
                    return true;
                }, 
                // window.open / target=_blank: never a second WebView.
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                onOpenWindow: (e) => {
                    const target = e?.nativeEvent?.targetUrl;
                    if (target)
                        openOutside(target);
                }, 
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                onNavigationStateChange: (nav) => {
                    canGoBackRef.current = nav?.canGoBack === true;
                    const verdict = classifyNavigation(shell, nav?.url ?? "");
                    if (verdict === "remint") {
                        lastMint = null;
                        if (remints.current.take())
                            void mintSession({ force: true });
                        else
                            setError("your web session keeps ending");
                        return;
                    }
                    if (verdict !== "ok")
                        return;
                    try {
                        const landing = onboarding.current.onNavigate(new URL(nav.url).pathname);
                        if (landing)
                            markOnboarded(landing);
                    }
                    catch { /* ignore */ }
                }, 
                // A new document means the page's recognizers are gone: stop listening.
                onLoadStart: () => speech.current?.dispose(), 
                // Progress events carry canGoBack too (client-side pushState navigations).
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                onLoadProgress: (e) => {
                    if (typeof e?.nativeEvent?.canGoBack === "boolean")
                        canGoBackRef.current = e.nativeEvent.canGoBack;
                }, 
                // Content process died / renderer gone: reloading the consumed one-time URL would
                // strand on /login — re-mint instead.
                onContentProcessDidTerminate: () => void mintSession({ force: true }), onRenderProcessGone: () => void mintSession({ force: true }), 
                // Main-frame failures only: one 404 image must never nuke the canvas.
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                onHttpError: (e) => {
                    const ne = e?.nativeEvent;
                    if (ne && ne.url === url && Number(ne.statusCode) >= 400) {
                        setError(`the app didn't load (${ne.statusCode})`);
                        report("canvas_error", { stage: "http", status: ne.statusCode, next: nextRef.current });
                    }
                }, 
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                onError: (e) => {
                    const ne = e?.nativeEvent;
                    if (!ne || !ne.url || ne.url === url) {
                        setError("connection problem");
                        report("canvas_error", { stage: "load", description: ne?.description ?? null, next: nextRef.current });
                    }
                }, ...(props.webViewProps ?? {}) })] }));
}
export default ShellCanvas;
const styles = (C) => StyleSheet.create({
    web: { flex: 1, backgroundColor: C.bg },
    center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: C.bg, gap: 14 },
    loadingText: { color: C.textMuted, fontSize: 14 },
    errorText: { color: C.text, fontSize: 15, textAlign: "center", paddingHorizontal: 40 },
    retry: { backgroundColor: C.accent, paddingHorizontal: 22, paddingVertical: 10, borderRadius: 12 },
    retryText: { color: C.onAccent, fontWeight: "700", fontSize: 15 },
    signOut: { paddingHorizontal: 22, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: C.border },
    signOutText: { color: C.textMuted, fontWeight: "600", fontSize: 15 },
    bar: {
        height: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 12,
        backgroundColor: C.surface, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border,
    },
    barBtn: { minWidth: 64 },
    barTitle: { color: C.text, fontSize: 15, fontWeight: "700", flex: 1, textAlign: "center" },
    backText: { color: C.accent, fontSize: 16, fontWeight: "600" },
});
