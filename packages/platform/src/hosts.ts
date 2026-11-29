/**
 * Public URL / host allowlist helpers.
 *
 * Sources:
 *   - safeNext: RealShift apps/web/lib/mfa.ts (83a8593) — the strictest of the copies
 *     (AgentShift's auth/callback copy misses the "/\" form, which browsers treat as "//").
 *   - publicBaseUrl: the `process.env.NEXT_PUBLIC_APP_URL ?? "https://www.realshiftapp.com"`
 *     pattern repeated in ~10 RealShift files (email, sms, screening, outbound voice…),
 *     now validated: an env value naming a host outside the allowlist never ends up in a
 *     link we email or text to someone.
 *   - isAllowedHost / isExternalUrl: the canvas-shell rule "external hosts → system
 *     browser" (store-shell standard §5) and open-redirect checks, from config.hosts.
 *
 * Pure.
 */
import type { PlatformConfig } from "./config";

type HostCfg = Pick<PlatformConfig, "hosts">;

/** A same-origin path to redirect to after sign-in, or the fallback. Never "//evil", "/\evil", or an absolute URL. */
export function safeNext(next: string | null | undefined, fallback = "/"): string {
  if (!next || typeof next !== "string") return fallback;
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  if (/[\u0000-\u001f]/.test(next)) return fallback;
  return next;
}

/** Is this host (no port) one the product may link to or redirect to? Case-insensitive. */
export function isAllowedHost(config: HostCfg, host: string | null | undefined): boolean {
  if (!host) return false;
  const h = host.trim().toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "");
  if (config.hosts.allowed.includes(h)) return true;
  return config.hosts.previewSuffixes.some((suf) => h.endsWith(suf) && h.length > suf.length);
}

/** Parse an absolute http(s) URL, or null. */
function parse(url: string): URL | null {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u : null;
  } catch {
    return null;
  }
}

/** True when an absolute URL points outside the product (the shell opens those in the system browser). */
export function isExternalUrl(config: HostCfg, url: string): boolean {
  const u = parse(url);
  if (!u) return false; // relative: same origin
  return !isAllowedHost(config, u.hostname);
}

/**
 * The product's public origin (no trailing slash) for links in email / SMS / push.
 * `envValue` is typically process.env.NEXT_PUBLIC_APP_URL; it is used only when it is an
 * https URL on an allowed host (http only for localhost), else https://<canonical>.
 */
export function publicBaseUrl(config: HostCfg, envValue?: string | null): string {
  const fallback = `https://${config.hosts.canonical}`;
  if (!envValue) return fallback;
  const u = parse(envValue.trim());
  if (!u) return fallback;
  const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
  if (local) return `${u.protocol}//${u.host}`;
  if (u.protocol !== "https:" || !isAllowedHost(config, u.hostname)) return fallback;
  return `https://${u.host}`;
}

/** An absolute public link for a same-origin path. */
export function publicUrl(config: HostCfg, path: string, envValue?: string | null): string {
  const p = safeNext(path, "/");
  return `${publicBaseUrl(config, envValue)}${p}`;
}
