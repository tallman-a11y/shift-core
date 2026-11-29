/**
 * "Is anyone actually here?" — bot and noise signals for analytics, error telemetry and
 * the unprompted voice greeting.
 *
 * Sources:
 *   - isLikelyBot / isUnloading: RealShift apps/web/lib/botSignals.ts at 5a33ba9 (main
 *     83a8593) — the store shell is exempted FIRST, before any other rule. AgentShift
 *     build2/infra exempts the shell only on the zero-size-window rule; RealShift's
 *     order is the family rule (an app UA must never be judged by a crawler heuristic).
 *     RealShift lost 100% of iOS-app error reports 11/14–11/28 because WKWebView reports
 *     outerWidth/outerHeight 0.
 *   - isBotUserAgent (server side): RealShift apps/web/lib/siteVisits.ts BOT_PATTERN.
 *   - isClientHangup (server side): AgentShift build2/infra src/lib/client-hangup.ts.
 *
 * Nothing here blocks a person: a wrong "bot" guess only skips analytics, error
 * telemetry and the unprompted voice greeting.
 *
 * The client half is injected with the product's shell detector, so it never imports a
 * product file. The server half is pure and runs in any Node server.
 */

/** Client-side crawler UA test (link previews, screenshot bots, uptime checks). */
export const UA_BOT =
  /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|prerender|puppeteer|playwright|phantomjs|selenium|screenshot|facebookexternalhit|whatsapp|telegram|discord|slack|twitter|linkedin|pinterest|embedly|vercel|python|go-http|java\/|curl|wget|axios|node-fetch|okhttp|scrapy|applebot|bingpreview|yandex|baidu|duckduck|gptbot|claudebot|ccbot/i;

/** Server-side: crawlers, link previews, monitors, scanners — broader than UA_BOT. */
export const SERVER_BOT_UA =
  /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|pingdom|uptime|monitor|preview|prerender|puppeteer|playwright|phantomjs|selenium|screenshot|embedly|facebookexternalhit|whatsapp|telegram|discord|skype|slack|twitter|linkedin|pinterest|vercel|python-requests|python-urllib|go-http-client|java\/|libwww|curl\/|wget\/|axios|node-fetch|okhttp|scrapy|ahrefs|semrush|mj12|dotbot|petalbot|bytespider|gptbot|claudebot|anthropic|openai|ccbot|applebot|bingpreview|yandex|baidu|duckduck|censys|shodan|zgrab|masscan|nmap/i;

/** Server-side: crawlers, link previews and monitors — not people. A missing UA is a bot (real browsers always send one). */
export function isBotUserAgent(ua: string | null | undefined): boolean {
  if (!ua) return true;
  return SERVER_BOT_UA.test(ua);
}

/** Server-side: the errors Node raises when the CLIENT went away — not a server fault. */
export function isClientHangup(err: unknown): boolean {
  const e = err as { message?: unknown; code?: unknown } | null;
  return e?.message === "aborted" || e?.code === "ECONNRESET" || e?.code === "ECONNABORTED";
}

export interface BotSignals {
  /** Best-effort, cached per page load. False for every real browser and ALWAYS false in the store shell. */
  isLikelyBot(): boolean;
  /** True once the page is being left (pagehide / beforeunload); a bfcache restore clears it. */
  isUnloading(): boolean;
  /** Test hook: clear the per-page-load cache and the listeners flag. */
  reset(): void;
}

/**
 * Build the client-side signals. `isShell` is the product's shell detector
 * (createShell(config).detectShellClient) — checked FIRST.
 */
export function createBotSignals(opts: { isShell: () => boolean }): BotSignals {
  let cached: boolean | null = null;
  let unloading = false;
  let installed = false;

  function install() {
    if (installed || typeof window === "undefined") return;
    installed = true;
    try {
      const mark = () => {
        unloading = true;
      };
      window.addEventListener("pagehide", mark);
      window.addEventListener("beforeunload", mark);
      // A bfcache restore brings the page back alive.
      window.addEventListener("pageshow", () => {
        unloading = false;
      });
    } catch {
      /* no listeners in this environment */
    }
  }

  return {
    isLikelyBot() {
      if (typeof window === "undefined") return true;
      if (cached !== null) return cached;
      let bot = false;
      try {
        const ua = navigator.userAgent || "";
        // Our own app shell (iOS WKWebView / Android WebView) is never a crawler, and
        // WKWebView reports outerWidth/outerHeight 0 — so the shell is exempt FIRST.
        if (opts.isShell()) bot = false;
        else if (!ua || UA_BOT.test(ua)) bot = true;
        else if (navigator.webdriver) bot = true;
        // Headless Chrome on desktop reports zero plugins; real desktop Chrome has the PDF viewer.
        else if (/Chrome\//.test(ua) && !/Mobile|Android|iPhone|iPad/.test(ua) && (navigator.plugins?.length ?? 1) === 0) bot = true;
        // A browser with no accepted languages at all is an automation default.
        else if (Array.isArray(navigator.languages) && navigator.languages.length === 0) bot = true;
        // Headless shells often report a zero-size outer window.
        else if (window.outerWidth === 0 || window.outerHeight === 0) bot = true;
      } catch {
        bot = false; // a throwing browser is still a browser
      }
      cached = bot;
      return bot;
    },
    isUnloading() {
      install();
      return unloading;
    },
    reset() {
      cached = null;
      unloading = false;
      installed = false;
    },
  };
}
