import { PlatformConfig } from './config.cjs';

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

type HostCfg = Pick<PlatformConfig, "hosts">;
/** A same-origin path to redirect to after sign-in, or the fallback. Never "//evil", "/\evil", or an absolute URL. */
declare function safeNext(next: string | null | undefined, fallback?: string): string;
/** Is this host (no port) one the product may link to or redirect to? Case-insensitive. */
declare function isAllowedHost(config: HostCfg, host: string | null | undefined): boolean;
/** True when an absolute URL points outside the product (the shell opens those in the system browser). */
declare function isExternalUrl(config: HostCfg, url: string): boolean;
/**
 * The product's public origin (no trailing slash) for links in email / SMS / push.
 * `envValue` is typically process.env.NEXT_PUBLIC_APP_URL; it is used only when it is an
 * https URL on an allowed host (http only for localhost), else https://<canonical>.
 */
declare function publicBaseUrl(config: HostCfg, envValue?: string | null): string;
/** An absolute public link for a same-origin path. */
declare function publicUrl(config: HostCfg, path: string, envValue?: string | null): string;

export { isAllowedHost, isExternalUrl, publicBaseUrl, publicUrl, safeNext };
