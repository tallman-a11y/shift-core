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
import type { PlatformConfig } from "./config";
import { isAppleWebViewUA } from "./shell";

export type NativeSpeechEvent =
  | { kind: "start"; id: string }
  | { kind: "result"; id: string; transcript: string; isFinal: boolean; confidence?: number }
  | { kind: "end"; id: string }
  | { kind: "error"; id: string; error: string; message?: string }
  | { kind: "permission"; id: string; granted: boolean };

type ResultAlt = { transcript: string; confidence: number };
type Result = { isFinal: boolean; 0: ResultAlt; length: number };
export type NativeResultEvent = { resultIndex: number; results: Result[] };
export type NativeErrorEvent = { error: string; message?: string };

/** The Web Speech surface callers already use; native and server recognizers both implement it. */
export interface SpeechRecognitionLike {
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

export interface NativeSpeech {
  readonly message: string;
  /** The app injected the flag and can carry messages: the native recognizer is usable. */
  available(): boolean;
  /** Ask the app for microphone + speech permission (shows the iOS prompts on first use). */
  requestPermission(timeoutMs?: number): Promise<boolean>;
  /** A SpeechRecognition-shaped recognizer backed by the app. */
  createRecognition(): SpeechRecognitionLike;
}

type W = Record<string, unknown> & { ReactNativeWebView?: { postMessage(s: string): void } };

export function createNativeSpeech(config: Pick<PlatformConfig, "shell">): NativeSpeech {
  const { speechMessage, speechFlag, speechCallback } = config.shell;
  const handlers = new Map<string, (evt: NativeSpeechEvent) => void>();
  let installedOn: unknown = null;
  let seq = 0;

  const w = (): W | undefined => (typeof window === "undefined" ? undefined : (window as unknown as W));
  const available = () => {
    const x = w();
    return !!x && x[speechFlag] === true && !!x.ReactNativeWebView;
  };

  function install() {
    const x = w();
    if (!x || installedOn === x) return;
    installedOn = x;
    x[speechCallback] = (evt: NativeSpeechEvent) => {
      const h = evt?.id ? handlers.get(evt.id) : undefined;
      if (h) h(evt);
    };
  }

  function post(msg: Record<string, unknown>) {
    try {
      w()?.ReactNativeWebView?.postMessage(JSON.stringify({ type: speechMessage, ...msg }));
    } catch {
      /* no bridge */
    }
  }

  function requestPermission(timeoutMs = 60_000): Promise<boolean> {
    if (!available()) return Promise.resolve(false);
    install();
    const id = `perm-${++seq}`;
    return new Promise<boolean>((resolve) => {
      const t = setTimeout(() => {
        handlers.delete(id);
        resolve(false);
      }, timeoutMs);
      handlers.set(id, (evt) => {
        if (evt.kind !== "permission") return;
        clearTimeout(t);
        handlers.delete(id);
        resolve(evt.granted);
      });
      post({ action: "permission", id });
    });
  }

  function createRecognition(): SpeechRecognitionLike {
    install();
    let id: string | null = null;
    let ended = false;
    // Confirmed segments so far; the live (interim) segment is appended on top.
    const finals: Result[] = [];

    const self: SpeechRecognitionLike = {
      continuous: false,
      interimResults: true,
      lang: "en-US",
      maxAlternatives: 1,
      onresult: null,
      onerror: null,
      onend: null,
      onstart: null,
      start() {
        if (id) return;
        if (!available()) {
          queueMicrotask(() => {
            self.onerror?.({ error: "not-supported", message: "No native recognizer" });
            self.onend?.();
          });
          return;
        }
        install();
        ended = false;
        finals.length = 0;
        id = `rec-${++seq}`;
        handlers.set(id, onEvent);
        post({ action: "start", id, lang: self.lang, interimResults: self.interimResults, continuous: self.continuous });
      },
      stop() {
        if (id) post({ action: "stop", id });
      },
      abort() {
        if (id) post({ action: "abort", id });
      },
    };

    function finish() {
      if (ended) return;
      ended = true;
      if (id) handlers.delete(id);
      id = null;
      self.onend?.();
    }

    function onEvent(evt: NativeSpeechEvent) {
      switch (evt.kind) {
        case "start":
          self.onstart?.();
          return;
        case "result": {
          const r: Result = { isFinal: evt.isFinal, 0: { transcript: evt.transcript, confidence: evt.confidence ?? -1 }, length: 1 };
          // Web Speech semantics: results[] is cumulative; resultIndex points at the first
          // result that changed. Finals accumulate, the interim is always last.
          const resultIndex = finals.length;
          if (evt.isFinal) finals.push(r);
          if (self.interimResults || evt.isFinal) self.onresult?.({ resultIndex, results: [...finals, ...(evt.isFinal ? [] : [r])] });
          return;
        }
        case "error":
          self.onerror?.({ error: evt.error, message: evt.message });
          finish();
          return;
        case "end":
          finish();
          return;
        default:
          return;
      }
    }

    return self;
  }

  return { message: speechMessage, available, requestPermission, createRecognition };
}

/**
 * Apple WebView law #2: in a WKWebView (iPad-as-Mac included) the Web Speech constructor
 * is a decoy, so record-then-transcribe on the server instead.
 */
export function preferServerRecognition(ua?: string | null): boolean {
  const u = ua ?? (typeof navigator === "undefined" ? null : navigator.userAgent);
  return isAppleWebViewUA(u);
}

export type SpeechEngine = "native" | "server" | "web" | null;

/**
 * The family engine order: the app's native recognizer → server transcription (Apple
 * WebView, or no Web Speech at all) → the browser's Web Speech API → none.
 */
export function chooseSpeechEngine(env: {
  nativeAvailable: boolean;
  serverSupported: boolean;
  webSpeechAvailable: boolean;
  preferServer: boolean;
}): SpeechEngine {
  if (env.nativeAvailable) return "native";
  if (env.serverSupported && (!env.webSpeechAvailable || env.preferServer)) return "server";
  if (env.webSpeechAvailable) return "web";
  return null;
}

const MIN_BLOB_BYTES = 4_000; // below this there is no real audio to transcribe
const QUIET_RMS = 0.003; // peak below this all window long = room tone

/**
 * The never-transcribe-silence gate (Apple WebView law 6, RealShift 7c6afd3). Skip when
 * cancelled, when there is no real audio, or when a HEALTHY analyser (it saw signal)
 * never rose above room tone — the model hallucinates words from silence. A suspended
 * analyser (all zeros, sawSignal false) is never trusted to call it silence.
 */
export function shouldTranscribe(r: { aborted: boolean; bytes: number; sawSignal: boolean; peak: number }): boolean {
  if (r.aborted) return false;
  if (r.bytes < MIN_BLOB_BYTES) return false;
  if (r.sawSignal && r.peak < QUIET_RMS) return false;
  return true;
}

/** Fewer than two letters or digits is never a sentence worth answering (scribe on breath and silence). */
export function cleanTranscript(raw: string | null | undefined): string {
  const text = (raw ?? "").trim();
  const letters = text.replace(/[^\p{L}\p{N}]/gu, "");
  return letters.length < 2 ? "" : text;
}
