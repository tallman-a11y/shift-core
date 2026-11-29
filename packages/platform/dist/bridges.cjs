'use strict';

// src/bridges.ts
function win() {
  return typeof window === "undefined" ? void 0 : window;
}
function webViewBridge() {
  const w = win();
  const b = w?.ReactNativeWebView;
  return b && typeof b.postMessage === "function" ? b : void 0;
}
function postToApp(message) {
  const b = webViewBridge();
  if (!b) return false;
  try {
    b.postMessage(JSON.stringify(message));
    return true;
  } catch {
    return false;
  }
}
var PLAN_REQUIRED_EVENT = "shift:plan-required";
function createBridges(config) {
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
      }
    }
  };
}

exports.PLAN_REQUIRED_EVENT = PLAN_REQUIRED_EVENT;
exports.createBridges = createBridges;
exports.postToApp = postToApp;
exports.webViewBridge = webViewBridge;
