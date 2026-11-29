'use strict';

// src/bot.ts
var UA_BOT = /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|prerender|puppeteer|playwright|phantomjs|selenium|screenshot|facebookexternalhit|whatsapp|telegram|discord|slack|twitter|linkedin|pinterest|embedly|vercel|python|go-http|java\/|curl|wget|axios|node-fetch|okhttp|scrapy|applebot|bingpreview|yandex|baidu|duckduck|gptbot|claudebot|ccbot/i;
var SERVER_BOT_UA = /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|pingdom|uptime|monitor|preview|prerender|puppeteer|playwright|phantomjs|selenium|screenshot|embedly|facebookexternalhit|whatsapp|telegram|discord|skype|slack|twitter|linkedin|pinterest|vercel|python-requests|python-urllib|go-http-client|java\/|libwww|curl\/|wget\/|axios|node-fetch|okhttp|scrapy|ahrefs|semrush|mj12|dotbot|petalbot|bytespider|gptbot|claudebot|anthropic|openai|ccbot|applebot|bingpreview|yandex|baidu|duckduck|censys|shodan|zgrab|masscan|nmap/i;
function isBotUserAgent(ua) {
  if (!ua) return true;
  return SERVER_BOT_UA.test(ua);
}
function isClientHangup(err) {
  const e = err;
  return e?.message === "aborted" || e?.code === "ECONNRESET" || e?.code === "ECONNABORTED";
}
function createBotSignals(opts) {
  let cached = null;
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
      window.addEventListener("pageshow", () => {
        unloading = false;
      });
    } catch {
    }
  }
  return {
    isLikelyBot() {
      if (typeof window === "undefined") return true;
      if (cached !== null) return cached;
      let bot = false;
      try {
        const ua = navigator.userAgent || "";
        if (opts.isShell()) bot = false;
        else if (!ua || UA_BOT.test(ua)) bot = true;
        else if (navigator.webdriver) bot = true;
        else if (/Chrome\//.test(ua) && !/Mobile|Android|iPhone|iPad/.test(ua) && (navigator.plugins?.length ?? 1) === 0) bot = true;
        else if (Array.isArray(navigator.languages) && navigator.languages.length === 0) bot = true;
        else if (window.outerWidth === 0 || window.outerHeight === 0) bot = true;
      } catch {
        bot = false;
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
    }
  };
}

exports.SERVER_BOT_UA = SERVER_BOT_UA;
exports.UA_BOT = UA_BOT;
exports.createBotSignals = createBotSignals;
exports.isBotUserAgent = isBotUserAgent;
exports.isClientHangup = isClientHangup;
