import { PlatformConfig } from './config.cjs';

/**
 * Speech, web half: the native recognizer bridge, the engine order, and the
 * never-transcribe-silence gates.
 *
 * Sources:
 *   - Native bridge: RealShift apps/web/lib/nativeSpeech.ts (83a8593) = AgentShift
 *     src/lib/native-speech.ts (identical logic; prefix and flags now come from config).
 *   - Engine order native → server → Web Speech: RealShift components/app/ChatInput.tsx
 *     and ShiftCompanion.tsx (`useBridge ? native : useShim ? server : new SR()`), made a
 *     pure function so every product picks the same engine.
 *   - preferServerRecognition: RealShift lib/serverRecognition.ts — Apple WebView law #2:
 *     webkitSpeechRecognition EXISTS in WKWebView but the service behind it is Safari-only
 *     (a decoy), and iPadOS WebViews masquerade as a Mac.
 *   - shouldTranscribe / cleanTranscript: AgentShift src/lib/server-recognition.ts +
 *     src/lib/transcript.ts (RealShift 7c6afd3's rule). FundShift's transcribe silence
 *     guard is still in progress on its fix wave; it should import these.
 *
 * Protocol (the app half is each product's mobile lib/speechBridge.ts):
 *   page → app   {type:"<pre>:speech", action:"start", id, lang, interimResults, continuous}
 *                {type:"<pre>:speech", action:"stop"|"abort"|"permission", id}
 *   app → page   window.__<pre>Speech({kind:"start"|"result"|"end"|"error"|"permission", ...})
 *
 * Client-safe; no-ops on the server.
 */

type NativeSpeechEvent = {
    kind: "start";
    id: string;
} | {
    kind: "result";
    id: string;
    transcript: string;
    isFinal: boolean;
    confidence?: number;
} | {
    kind: "end";
    id: string;
} | {
    kind: "error";
    id: string;
    error: string;
    message?: string;
} | {
    kind: "permission";
    id: string;
    granted: boolean;
};
type ResultAlt = {
    transcript: string;
    confidence: number;
};
type Result = {
    isFinal: boolean;
    0: ResultAlt;
    length: number;
};
type NativeResultEvent = {
    resultIndex: number;
    results: Result[];
};
type NativeErrorEvent = {
    error: string;
    message?: string;
};
/** The Web Speech surface callers already use; native and server recognizers both implement it. */
interface SpeechRecognitionLike {
    continuous: boolean;
    interimResults: boolean;
    lang: string;
    maxAlternatives: number;
    onresult: ((e: NativeResultEvent) => void) | null;
    onerror: ((e: NativeErrorEvent) => void) | null;
    onend: (() => void) | null;
    onstart: (() => void) | null;
    start(): void;
    stop(): void;
    abort(): void;
}
interface NativeSpeech {
    readonly message: string;
    /** The app injected the flag and can carry messages: the native recognizer is usable. */
    available(): boolean;
    /** Ask the app for microphone + speech permission (shows the iOS prompts on first use). */
    requestPermission(timeoutMs?: number): Promise<boolean>;
    /** A SpeechRecognition-shaped recognizer backed by the app. */
    createRecognition(): SpeechRecognitionLike;
}
declare function createNativeSpeech(config: Pick<PlatformConfig, "shell">): NativeSpeech;
/**
 * Apple WebView law #2: in a WKWebView (iPad-as-Mac included) the Web Speech constructor
 * is a decoy, so record-then-transcribe on the server instead.
 */
declare function preferServerRecognition(ua?: string | null): boolean;
type SpeechEngine = "native" | "server" | "web" | null;
/**
 * The family engine order: the app's native recognizer → server transcription (Apple
 * WebView, or no Web Speech at all) → the browser's Web Speech API → none.
 */
declare function chooseSpeechEngine(env: {
    nativeAvailable: boolean;
    serverSupported: boolean;
    webSpeechAvailable: boolean;
    preferServer: boolean;
}): SpeechEngine;
/**
 * The never-transcribe-silence gate (Apple WebView law 6, RealShift 7c6afd3). Skip when
 * cancelled, when there is no real audio, or when a HEALTHY analyser (it saw signal)
 * never rose above room tone — the model hallucinates words from silence. A suspended
 * analyser (all zeros, sawSignal false) is never trusted to call it silence.
 */
declare function shouldTranscribe(r: {
    aborted: boolean;
    bytes: number;
    sawSignal: boolean;
    peak: number;
}): boolean;
/** Fewer than two letters or digits is never a sentence worth answering (scribe on breath and silence). */
declare function cleanTranscript(raw: string | null | undefined): string;

export { type NativeErrorEvent, type NativeResultEvent, type NativeSpeech, type NativeSpeechEvent, type SpeechEngine, type SpeechRecognitionLike, chooseSpeechEngine, cleanTranscript, createNativeSpeech, preferServerRecognition, shouldTranscribe };
