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
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, BackHandler, Linking, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView, type Edge } from "react-native-safe-area-context";
import Constants from "expo-constants";
import type { ShellConfig } from "../config.js";
import { shellUserAgent } from "../config.js";
import { shellHeaders } from "../http.js";
import {
  canReuseWebSession, canvasNext, classifyNavigation, createOnboardingTracker, createRemintBudget, decideNavigation,
  injectedFlagsJs, isAppHost, mintOutcome, parseShellMessage, withShellParam, type MintRecord,
} from "../rules.js";
import { iapAvailable, createIap } from "../iap/iap.js";
import { createSpeechBridge, speechBridgeAvailable, type SpeechBridge } from "../speech/bridge.js";

// react-native-webview's NATIVE module ships only in binaries built with it. An OTA can
// reach an older binary, so resolve it defensively (RealShift build-16 safety).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let WebViewComp: any = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  WebViewComp = (require("react-native-webview") as typeof import("react-native-webview")).WebView;
} catch {
  WebViewComp = null;
}

// The last successful mint in this app process (canReuseWebSession). Module scope on
// purpose: it outlives one canvas screen, never an app launch.
let lastMint: MintRecord | null = null;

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
  onMintResponse?: (status: number, body: unknown, ctx: { signOut: () => void }) => MintHookResult | Promise<MintHookResult>;
  /** Onboarding finished (the wizard's message, or a destination after the wizard). */
  onOnboarded?: (landing: string) => void;
  /** Bridge messages with our prefix the shell doesn't handle. */
  onMessage?: (type: string, msg: Record<string, unknown>) => void;
  /**
   * Called before the shell's navigation decision for app-host loads. Return false to
   * block the load (e.g. FundShift page mode rewrites /dashboard links to ?embed=1).
   */
  interceptNavigation?: (req: { url: string; isTopFrame?: boolean }, inject: (js: string) => void) => boolean | void;
  /** Telemetry sink ("canvas_error", "onboarding_done"). */
  report?: (event: string, meta?: Record<string, unknown>) => void;
  /** Extra WebView props (merged last). */
  webViewProps?: Record<string, unknown>;
};

export function ShellCanvas(props: ShellCanvasProps) {
  const { shell } = props;
  const C = shell.theme;
  const router = useRouter();
  // Callbacks from props are read through hookRef, so an inline arrow never re-creates
  // mintSession (which would re-mint on every render).
  const hookRef = useRef(props);
  hookRef.current = props;
  const params = useLocalSearchParams<{ next?: string }>();
  const home = shell.webSession.homePath;
  const paramNext = canvasNext(props.next ?? params.next, home);
  const pushed = !!props.pushed;
  const report = useCallback((event: string, meta?: Record<string, unknown>) => hookRef.current.report?.(event, meta), []);

  // The hint each mint sends lives in a ref, so finishing onboarding (which moves it to
  // home) never re-mints by itself; a NEW `next` still does (RealShift).
  const nextRef = useRef(paramNext);
  const lastParamNext = useRef(paramNext);
  const onboarding = useRef(createOnboardingTracker(shell.onboarding));
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const minting = useRef(false);
  const leaving = useRef(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const webRef = useRef<any>(null);
  const canGoBackRef = useRef(false);
  const subscribing = useRef(false);
  const remints = useRef(createRemintBudget(shell.webSession.remintBudget.max, shell.webSession.remintBudget.windowMs));

  const iapOn = !!shell.iap && iapAvailable();
  // Connect + listen for the app lifetime; never torn down by this screen.
  useEffect(() => { if (iapOn) createIap(shell).ensureStarted(); }, [iapOn, shell]);

  // Native speech bridge: the canvas drives the on-device recognizer via postMessage.
  const speech = useRef<SpeechBridge | null>(null);
  const speechOn = speechBridgeAvailable();
  useEffect(() => {
    if (!speechOn) return;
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
    if (Platform.OS !== "android") return undefined;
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
    if (leaving.current) return;
    leaving.current = true;
    lastMint = null;
    speech.current?.dispose();
    void shell.auth.signOutLocal().catch(() => undefined).finally(() => {
      router.replace(shell.routes.login as never);
    });
  }, [router, shell]);

  const markOnboarded = useCallback((landing: string) => {
    nextRef.current = shell.onboarding?.doneNext ?? home;
    report("onboarding_done", { landing });
    hookRef.current.onOnboarded?.(landing);
  }, [shell, home, report]);

  const mintSession = useCallback(async (opts: { force?: boolean } = {}) => {
    if (minting.current || leaving.current) return;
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
      if (!token) { signOutToLogin(); return; }
      if (!opts.force && pushed && canReuseWebSession(lastMint, userId, Date.now())) {
        setUrl(`${shell.apiUrl}${next}`);
        return;
      }
      const res = await fetch(`${shell.apiUrl}${shell.webSession.mintPath}`, {
        method: "POST",
        headers: shellHeaders(shell, Platform.OS, token, true),
        body: JSON.stringify({ next }),
      });
      const body: unknown = await res.json().catch(() => null);
      if (res.status !== 401 && hookRef.current.onMintResponse) {
        const r = await hookRef.current.onMintResponse(res.status, body, { signOut: signOutToLogin });
        if (r === "handled") return;
      }
      const out = mintOutcome(res.status, body);
      if (out.kind === "signed-out") { signOutToLogin(); return; }
      if (out.kind === "error") throw new Error(out.message);
      if (userId) lastMint = { userId, at: Date.now() };
      setUrl(out.url);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setError(message);
      report("canvas_error", { stage: "mint", message, next });
    } finally {
      minting.current = false;
    }
  }, [shell, pushed, signOutToLogin, report]);

  useEffect(() => { void mintSession(); }, [mintSession]);

  // Navigated here again with a different `next` while mounted: open that instead.
  useEffect(() => {
    if (paramNext === lastParamNext.current) return;
    lastParamNext.current = paramNext;
    nextRef.current = paramNext;
    remints.current.reset();
    void mintSession({ force: true });
  }, [paramNext, mintSession]);

  const openOutside = useCallback((target: string) => {
    if (/^(mailto|tel|sms):/i.test(target)) { void Linking.openURL(target).catch(() => undefined); return; }
    if (shell.externalLinks === "sheet") {
      const t = isAppHost(shell, target) ? withShellParam(shell, target) : target;
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const WebBrowser = require("expo-web-browser") as typeof import("expo-web-browser");
        WebBrowser.openBrowserAsync(t).catch(() => Linking.openURL(t).catch(() => undefined));
        return;
      } catch { /* fall through to the system browser */ }
      void Linking.openURL(t).catch(() => undefined);
      return;
    }
    void Linking.openURL(target).catch(() => undefined);
  }, [shell]);

  const injected = useMemo(
    () => injectedFlagsJs(shell, { iap: iapOn, speech: speechOn, extra: props.injectedJavaScript }),
    [shell, iapOn, speechOn, props.injectedJavaScript],
  );
  const ua = shellUserAgent(shell, Constants.expoConfig?.version);
  const s = styles(C);

  const retry = () => { remints.current.reset(); void mintSession({ force: true }); };
  const back = () => (router.canGoBack() ? router.back() : router.replace("/" as never));

  const bar = props.header ?? (pushed ? (
    <View style={s.bar}>
      <Pressable onPress={back} hitSlop={10} style={s.barBtn} accessibilityRole="button" accessibilityLabel="Back to the app">
        <Text style={s.backText}>‹ Back</Text>
      </Pressable>
      <Text style={s.barTitle} numberOfLines={1}>{props.title ?? "Canvas"}</Text>
      <View style={s.barBtn} />
    </View>
  ) : null);
  const edges = props.safeAreaEdges ?? ["top"];

  if (!WebViewComp) {
    return (
      <View style={s.center}>
        <Text style={s.errorText}>
          The canvas needs the latest app version — update {shell.productName} from your app store, then reopen.
        </Text>
      </View>
    );
  }

  if (error) {
    return (
      <SafeAreaView edges={edges} style={s.web}>
        {bar}
        <View style={s.center}>
          <Text style={s.errorText}>Couldn&apos;t open your canvas — {error}</Text>
          <Pressable onPress={retry} style={s.retry}>
            <Text style={s.retryText}>Try again</Text>
          </Pressable>
          {/* Escape hatch: a dead session never strands the user here. */}
          <Pressable onPress={signOutToLogin} style={s.signOut}>
            <Text style={s.signOutText}>Sign out</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  if (!url) {
    return (
      <SafeAreaView edges={edges} style={s.web}>
        {bar}
        <View style={s.center}>
          <ActivityIndicator size="large" color={C.accent} />
          <Text style={s.loadingText}>Opening your canvas…</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={edges} style={s.web}>
      {bar}
      <WebViewComp
        ref={webRef}
        source={{ uri: url }}
        style={s.web}
        applicationNameForUserAgent={ua}
        injectedJavaScriptBeforeContentLoaded={injected}
        injectedJavaScriptBeforeContentLoadedForMainFrameOnly={!props.injectIntoFrames}
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        onMessage={(e: any) => {
          const msg = parseShellMessage(shell, e?.nativeEvent?.data);
          if (!msg) return;
          if (msg.kind === "speech") { speech.current?.handle(msg.msg); return; }
          if (msg.kind === "signout") { signOutToLogin(); return; }
          if (msg.kind === "onboarded") { if (onboarding.current.onMessage()) markOnboarded(msg.dest ?? "message"); return; }
          if (msg.kind === "subscribe") {
            if (!iapOn || !shell.iap) return;
            subscribing.current = true;
            router.push(shell.iap.subscribeHref(msg.msg) as never);
            return;
          }
          hookRef.current.onMessage?.(msg.type, msg.msg);
        }}
        allowsBackForwardNavigationGestures={false}
        pullToRefreshEnabled={false}
        allowsInlineMediaPlayback
        // The shell grants autoplay (browsers don't): the web gates auto-spoken audio on the UA (WebView law #7).
        mediaPlaybackRequiresUserAction={false}
        mediaCapturePermissionGrantType="grantIfSameHostElsePrompt"
        startInLoadingState
        renderLoading={() => (
          <View style={[s.center, StyleSheet.absoluteFill]}>
            <ActivityIndicator size="large" color={C.accent} />
          </View>
        )}
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        onShouldStartLoadWithRequest={(req: any) => {
          const decision = decideNavigation(shell, req);
          if (decision === "os" || decision === "browser") { openOutside(req.url); return false; }
          const hook = hookRef.current.interceptNavigation;
          if (hook && hook(req, (js) => webRef.current?.injectJavaScript?.(js)) === false) return false;
          return true;
        }}
        // window.open / target=_blank: never a second WebView.
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        onOpenWindow={(e: any) => {
          const target = e?.nativeEvent?.targetUrl;
          if (target) openOutside(target);
        }}
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        onNavigationStateChange={(nav: any) => {
          canGoBackRef.current = nav?.canGoBack === true;
          const verdict = classifyNavigation(shell, nav?.url ?? "");
          if (verdict === "remint") {
            lastMint = null;
            if (remints.current.take()) void mintSession({ force: true });
            else setError("your web session keeps ending");
            return;
          }
          if (verdict !== "ok") return;
          try {
            const landing = onboarding.current.onNavigate(new URL(nav.url).pathname);
            if (landing) markOnboarded(landing);
          } catch { /* ignore */ }
        }}
        // A new document means the page's recognizers are gone: stop listening.
        onLoadStart={() => speech.current?.dispose()}
        // Progress events carry canGoBack too (client-side pushState navigations).
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        onLoadProgress={(e: any) => {
          if (typeof e?.nativeEvent?.canGoBack === "boolean") canGoBackRef.current = e.nativeEvent.canGoBack;
        }}
        // Content process died / renderer gone: reloading the consumed one-time URL would
        // strand on /login — re-mint instead.
        onContentProcessDidTerminate={() => void mintSession({ force: true })}
        onRenderProcessGone={() => void mintSession({ force: true })}
        // Main-frame failures only: one 404 image must never nuke the canvas.
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        onHttpError={(e: any) => {
          const ne = e?.nativeEvent;
          if (ne && ne.url === url && Number(ne.statusCode) >= 400) {
            setError(`the app didn't load (${ne.statusCode})`);
            report("canvas_error", { stage: "http", status: ne.statusCode, next: nextRef.current });
          }
        }}
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        onError={(e: any) => {
          const ne = e?.nativeEvent;
          if (!ne || !ne.url || ne.url === url) {
            setError("connection problem");
            report("canvas_error", { stage: "load", description: ne?.description ?? null, next: nextRef.current });
          }
        }}
        {...(props.webViewProps ?? {})}
      />
    </SafeAreaView>
  );
}

export default ShellCanvas;

const styles = (C: ShellConfig["theme"]) =>
  StyleSheet.create({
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
