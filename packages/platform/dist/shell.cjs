'use strict';

// src/shell.ts
var IOS_BROWSERS = /CriOS|FxiOS|FxIOS|EdgiOS/;
function isAppleWebViewUA(ua) {
  if (!ua) return false;
  return /AppleWebKit/.test(ua) && !/Safari\//.test(ua) && !IOS_BROWSERS.test(ua);
}
function isAndroidWebViewUA(ua) {
  return !!ua && /; wv\)/.test(ua);
}
function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function shellAppRule(productName) {
  return `

APP RULE (overrides everything above): the user is inside the ${productName} mobile app. Do not use the words plan, tier, pricing, price, cost, upgrade, subscription, billing, or Stripe, and never say where anything can be bought. If the user asks about any of those, reply only: "That is not something I can help with in the app." then offer what you can do for them. If something is not available to this account, say only that it is not included in their account. Never suggest opening Settings or the website for it.`;
}
function createShell(config) {
  const { uaToken, header, cookie, attr } = config.shell;
  const tokenRe = new RegExp(`${escapeRe(uaToken)}/`);
  const cookieRe = new RegExp(`(?:^|;\\s*)${escapeRe(cookie)}=1(?:;|$)`);
  const isShellUA = (ua) => {
    if (!ua) return false;
    if (ua.includes(uaToken)) return true;
    if (isAndroidWebViewUA(ua)) return true;
    return isAppleWebViewUA(ua);
  };
  const stampScript = `(function(){try{var u=navigator.userAgent||"";var s=u.indexOf(${JSON.stringify(uaToken)})>-1||/(?:^|;\\s*)${escapeRe(cookie)}=1(?:;|$)/.test(document.cookie||"")||/; wv\\)/.test(u)||("ReactNativeWebView" in window)||(/AppleWebKit/.test(u)&&!/Safari\\//.test(u)&&!/CriOS|FxiOS|FxIOS|EdgiOS/.test(u));if(s){document.documentElement.setAttribute(${JSON.stringify(attr)},"1");}}catch(e){}})();`;
  const datasetKey = attr.replace(/^data-/, "").replace(/-([a-z])/g, (_m, c) => c.toUpperCase());
  return {
    uaToken,
    header,
    cookie,
    attr,
    isNativeShellUA: (ua) => !!ua && tokenRe.test(ua),
    isShellUA,
    isShellRequest(h, cookieArg) {
      if (h.get(header)) return true;
      if (isShellUA(h.get("user-agent"))) return true;
      const c = cookieArg ?? h.get("cookie");
      return !!c && cookieRe.test(c);
    },
    detectShellClient() {
      if (typeof window === "undefined" || typeof document === "undefined") return false;
      try {
        const el = document.documentElement;
        if (el?.dataset?.[datasetKey] || el?.getAttribute?.(attr)) return true;
        if ("ReactNativeWebView" in window) return true;
        if (cookieRe.test(document.cookie || "")) return true;
        return isShellUA(navigator.userAgent);
      } catch {
        return false;
      }
    },
    stampScript,
    appRule: shellAppRule(config.product.name)
  };
}

exports.createShell = createShell;
exports.isAndroidWebViewUA = isAndroidWebViewUA;
exports.isAppleWebViewUA = isAppleWebViewUA;
exports.shellAppRule = shellAppRule;
