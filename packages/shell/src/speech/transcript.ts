/**
 * Silence guard (RealShift 7c6afd3 lesson, FundShift fix/review shellRules): a recognizer
 * hearing breath or room noise returns one-letter "words"; a conversation loop that
 * answers them talks to itself forever. Fewer than 2 letters = nothing was said. Pure.
 */
export function isMeaningfulTranscript(text: string | null | undefined): boolean {
  if (!text) return false;
  const letters = text.match(/\p{L}/gu);
  return !!letters && letters.length >= 2;
}

/** The JS that hands one event to the page's speech callback (`window.__<p>Speech`). */
export function speechEventJs(callback: string, evt: unknown): string {
  // Only a function call reaches the page; the trailing `true` keeps WKWebView happy.
  return `window.${callback} && window.${callback}(${JSON.stringify(evt)}); true;`;
}
