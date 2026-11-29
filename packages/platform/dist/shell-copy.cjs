'use strict';

// src/shell-copy.ts
var NOT_INCLUDED = "That isn\u2019t included in your account.";
var ACCESS_PAUSED = "Your account doesn\u2019t currently include access. Everything you built is still here.";
var PURCHASE_BLOCK_MESSAGE = {
  demo: "This sample account can\u2019t buy a plan.",
  founder: "Your account already includes everything.",
  external: "Your plan is billed outside the app.",
  seat: "Your plan is managed by your organization.",
  managed: "Your plan is billed outside the app."
};
var SHELL_FORBIDDEN_WORDS = /\b(price|prices|pricing|plan|plans|tier|tiers|upgrade|subscribe|subscription|billing|billed|stripe|checkout|trial|founding)\b|\$\d|on the web|website/i;
function createShellCopy(opts = {}) {
  for (const [k, v] of Object.entries(opts.shellFeature ?? {})) {
    if (SHELL_FORBIDDEN_WORDS.test(v)) throw new Error(`createShellCopy: shell line for "${k}" sells or names a plan: ${JSON.stringify(v)}`);
  }
  return {
    accessMessage(reason, { shell }) {
      if (shell) {
        if (reason === "trial_ended") return ACCESS_PAUSED;
        return opts.shellFeature?.[reason] ?? NOT_INCLUDED;
      }
      if (reason === "trial_ended") return opts.webTrialEnded ?? "Your trial has ended. Pick a plan to keep going.";
      return opts.webFeature?.[reason] ?? opts.webNotIncluded ?? "Your plan does not include this.";
    }
  };
}
function trialNotification(m, days) {
  if (m === "t0") return { title: "Your account access has paused", body: "Everything you built is still here." };
  const d = Math.max(0, Math.floor(days));
  return {
    title: `Your account access changes in ${d} day${d === 1 ? "" : "s"}`,
    body: "Everything you build stays where it is."
  };
}

exports.ACCESS_PAUSED = ACCESS_PAUSED;
exports.NOT_INCLUDED = NOT_INCLUDED;
exports.PURCHASE_BLOCK_MESSAGE = PURCHASE_BLOCK_MESSAGE;
exports.SHELL_FORBIDDEN_WORDS = SHELL_FORBIDDEN_WORDS;
exports.createShellCopy = createShellCopy;
exports.trialNotification = trialNotification;
