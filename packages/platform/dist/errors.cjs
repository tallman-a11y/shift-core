'use strict';

// src/errors.ts
function isProduction() {
  const p = globalThis.process;
  return p?.env?.NODE_ENV === "production";
}
function createClientErrorReporter(opts) {
  const max = opts.maxPerMinute ?? 10;
  const sent = [];
  const recent = /* @__PURE__ */ new Map();
  const enabled = opts.enabled ?? isProduction;
  function allowed(message, now) {
    const last = recent.get(message);
    if (last != null && now - last < 5e3) return false;
    recent.set(message, now);
    if (recent.size > 200) recent.delete(recent.keys().next().value);
    while (sent.length > 0 && now - sent[0] > 6e4) sent.shift();
    if (sent.length >= max) return false;
    sent.push(now);
    return true;
  }
  return function reportClientError(payload) {
    if (typeof window === "undefined") return;
    try {
      if (opts.signals && (opts.signals.isLikelyBot() || opts.signals.isUnloading())) return;
    } catch {
    }
    try {
      if (!enabled()) return;
    } catch {
      return;
    }
    try {
      const message = (payload.message || "Client error").slice(0, 2e3);
      if (!allowed(message, Date.now())) return;
      const path = payload.url ?? payload.route ?? window.location?.pathname ?? null;
      const body = JSON.stringify({
        ...payload,
        message,
        url: path,
        route: payload.route ?? path,
        context: { ...payload.context ?? {}, userAgent: (navigator.userAgent || "").slice(0, 300) }
      });
      const endpoint = opts.endpoint;
      const beacon = () => {
        try {
          navigator.sendBeacon?.(endpoint, new Blob([body], { type: "text/plain;charset=UTF-8" }));
        } catch {
        }
      };
      try {
        void fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=UTF-8" },
          body,
          keepalive: true
        }).catch(beacon);
      } catch {
        beacon();
      }
    } catch {
    }
  };
}
async function readClientErrorBody(req) {
  try {
    const parsed = JSON.parse(await req.text());
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
function clientReportLevel() {
  return "warning";
}
function clip(s, max) {
  if (!s) return null;
  return s.length > max ? s.slice(0, max) : s;
}

exports.clientReportLevel = clientReportLevel;
exports.clip = clip;
exports.createClientErrorReporter = createClientErrorReporter;
exports.readClientErrorBody = readClientErrorBody;
