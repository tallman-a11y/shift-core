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
import type { PlatformConfig } from "./config";

export interface RNWebViewBridge {
  postMessage(message: string): void;
}

type W = Record<string, unknown> & { ReactNativeWebView?: RNWebViewBridge };

function win(): W | undefined {
  return typeof window === "undefined" ? undefined : (window as unknown as W);
}

/** The react-native-webview bridge object, when this page runs inside the app. */
export function webViewBridge(): RNWebViewBridge | undefined {
  const w = win();
  const b = w?.ReactNativeWebView;
  return b && typeof b.postMessage === "function" ? b : undefined;
}

/** Post one JSON message to the app. False when there is no app or the post threw. */
export function postToApp(message: Record<string, unknown>): boolean {
  const b = webViewBridge();
  if (!b) return false;
  try {
    b.postMessage(JSON.stringify(message));
    return true;
  } catch {
    return false;
  }
}

/** Anything with `auth.signOut(opts?)` — a Supabase client, or a stand-in. */
export interface SignOutClient {
  auth: { signOut(opts?: { scope?: "global" | "local" | "others" }): Promise<unknown> };
}

/** Raised by a client that got a 402; a PlanRequired notice turns it into "See plans" when the IAP bridge exists. */
export const PLAN_REQUIRED_EVENT = "shift:plan-required";

export interface Bridges {
  readonly signOutMessage: string;
  readonly iapMessage: string;
  /** Tell the app to sign its native session out and show the native login. */
  notifyShellSignOut(): boolean;
  /**
   * Sign out of this session, telling the app first when we are inside it. Returns true
   * when the app was told — the caller should then skip its own navigation (the app is
   * replacing the WebView with the native login). Never throws.
   */
  signOutEverywhere(client: SignOutClient, opts?: { scope?: "local" | "global" }): Promise<boolean>;
  /** The app injected the IAP flag AND the WebView bridge exists. */
  nativeIapAvailable(): boolean;
  /** Ask the app to open its subscription screen (App Review 3.1.1: through Apple, never a web checkout). */
  openNativeSubscribe(plan?: string | null): boolean;
  /** The plan an upgrade prompt should highlight, limited to what the app sells (config.apple.products). */
  nativePlanFor(plan: string | null | undefined): string | null;
  /** Tell the page a plan gate was hit (no-op outside the iOS app's IAP binaries). */
  announcePlanRequired(plan?: string | null): void;
}

export function createBridges(config: Pick<PlatformConfig, "shell" | "apple">): Bridges {
  const { signOutMessage, iapMessage, iapFlag } = config.shell;
  const sellable = new Set(Object.values(config.apple?.products ?? {}).map((p) => p.plan));

  const nativeIapAvailable = () => {
    const w = win();
    return !!w && w[iapFlag] === true && !!webViewBridge();
  };

  return {
    signOutMessage,
    iapMessage,
    notifyShellSignOut: () => postToApp({ type: signOutMessage }),
    async signOutEverywhere(client, opts = {}) {
      const inApp = postToApp({ type: signOutMessage });
      try {
        await client.auth.signOut({ scope: opts.scope ?? "local" });
      } catch {
        /* best effort: the cookie is cleared locally either way */
      }
      return inApp;
    },
    nativeIapAvailable,
    openNativeSubscribe(plan) {
      if (!nativeIapAvailable()) return false;
      const p = plan ?? null;
      return postToApp({ type: iapMessage, tier: p, plan: p });
    },
    nativePlanFor(plan) {
      return plan && sellable.has(plan) ? plan : null;
    },
    announcePlanRequired(plan) {
      if (!nativeIapAvailable()) return;
      try {
        window.dispatchEvent(new CustomEvent(PLAN_REQUIRED_EVENT, { detail: { plan: plan ?? null } }));
      } catch {
        /* no DOM */
      }
    },
  };
}
