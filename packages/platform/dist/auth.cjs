'use strict';

// src/auth.ts
function bearerToken(headers) {
  const h = headers.get("authorization") ?? headers.get("Authorization") ?? "";
  if (!/^Bearer\s+/i.test(h)) return null;
  const t = h.replace(/^Bearer\s+/i, "").trim();
  return t || null;
}
async function resolveAuthedUser(request, deps) {
  const cookie = await deps.cookieSession();
  if (cookie.user) return { user: cookie.user, db: cookie.db, via: "cookie" };
  const token = bearerToken(request.headers);
  if (token) {
    let user = null;
    try {
      user = await deps.verifyAccessToken(token);
    } catch {
      user = null;
    }
    if (user) return { user, db: deps.userClientForToken(token), via: "bearer" };
  }
  return { user: null, db: cookie.db, via: null };
}
var norm = (s) => (s ?? "").trim().toLowerCase();
function seatActivation(seat, user) {
  if (seat.status === "revoked") return { ok: false, reason: "revoked" };
  const email_matches = norm(seat.email) !== "" && norm(seat.email) === norm(user.email);
  if (seat.auth_user_id === user.id) return { ok: true, email_matches, rebind: true };
  if (seat.auth_user_id) return { ok: false, reason: "other_account" };
  return { ok: true, email_matches, rebind: false };
}
var EMAIL_PROVING_METHODS = /* @__PURE__ */ new Set(["magiclink", "otp", "recovery", "invite", "oauth", "sso/saml"]);
function b64urlToString(s) {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=");
  if (typeof atob === "function") {
    const bin = atob(b64);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  }
  return Buffer.from(b64, "base64").toString("utf8");
}
function authMethodsOf(accessToken) {
  if (!accessToken) return [];
  const parts = accessToken.split(".");
  if (parts.length < 2) return [];
  try {
    const payload = JSON.parse(b64urlToString(parts[1]));
    if (!Array.isArray(payload.amr)) return [];
    return payload.amr.map((a) => a && typeof a === "object" ? String(a.method ?? "") : "").filter(Boolean);
  } catch {
    return [];
  }
}
function sessionProvesEmail(accessToken) {
  return authMethodsOf(accessToken).some((m) => EMAIL_PROVING_METHODS.has(m));
}
function escapeLikePattern(s) {
  return s.replace(/\\/g, "\\\\").replace(/[%_]/g, (m) => `\\${m}`).replace(/\*/g, "\\*");
}

exports.EMAIL_PROVING_METHODS = EMAIL_PROVING_METHODS;
exports.authMethodsOf = authMethodsOf;
exports.bearerToken = bearerToken;
exports.escapeLikePattern = escapeLikePattern;
exports.resolveAuthedUser = resolveAuthedUser;
exports.seatActivation = seatActivation;
exports.sessionProvesEmail = sessionProvesEmail;
