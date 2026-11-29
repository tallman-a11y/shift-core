'use strict';

// src/hosts.ts
function safeNext(next, fallback = "/") {
  if (!next || typeof next !== "string") return fallback;
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  if (/[\u0000-\u001f]/.test(next)) return fallback;
  return next;
}
function isAllowedHost(config, host) {
  if (!host) return false;
  const h = host.trim().toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "");
  if (config.hosts.allowed.includes(h)) return true;
  return config.hosts.previewSuffixes.some((suf) => h.endsWith(suf) && h.length > suf.length);
}
function parse(url) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u : null;
  } catch {
    return null;
  }
}
function isExternalUrl(config, url) {
  const u = parse(url);
  if (!u) return false;
  return !isAllowedHost(config, u.hostname);
}
function publicBaseUrl(config, envValue) {
  const fallback = `https://${config.hosts.canonical}`;
  if (!envValue) return fallback;
  const u = parse(envValue.trim());
  if (!u) return fallback;
  const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
  if (local) return `${u.protocol}//${u.host}`;
  if (u.protocol !== "https:" || !isAllowedHost(config, u.hostname)) return fallback;
  return `https://${u.host}`;
}
function publicUrl(config, path, envValue) {
  const p = safeNext(path, "/");
  return `${publicBaseUrl(config, envValue)}${p}`;
}

exports.isAllowedHost = isAllowedHost;
exports.isExternalUrl = isExternalUrl;
exports.publicBaseUrl = publicBaseUrl;
exports.publicUrl = publicUrl;
exports.safeNext = safeNext;
