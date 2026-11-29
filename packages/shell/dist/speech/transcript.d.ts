/**
 * Silence guard (RealShift 7c6afd3 lesson, FundShift fix/review shellRules): a recognizer
 * hearing breath or room noise returns one-letter "words"; a conversation loop that
 * answers them talks to itself forever. Fewer than 2 letters = nothing was said. Pure.
 */
export declare function isMeaningfulTranscript(text: string | null | undefined): boolean;
/** The JS that hands one event to the page's speech callback (`window.__<p>Speech`). */
export declare function speechEventJs(callback: string, evt: unknown): string;
