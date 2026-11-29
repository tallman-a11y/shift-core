// Ported from RealShift lib/__tests__/nativeSpeech.test.ts = AgentShift src/lib/native-speech.test.ts,
// plus AgentShift's server-transcription gates (native-bridges.test.ts) and the engine order.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chooseSpeechEngine, cleanTranscript, createNativeSpeech, preferServerRecognition, shouldTranscribe } from "./speech";
import { AGENTSHIFT, REALSHIFT } from "./__fixtures__/products";

type Posted = { type: string; action: string; id: string; lang?: string; interimResults?: boolean; continuous?: boolean };

for (const cfg of [REALSHIFT, AGENTSHIFT]) {
  const pre = cfg.shell.bridgePrefix;
  const flag = cfg.shell.speechFlag;
  const cb = cfg.shell.speechCallback;
  const posted: Posted[] = [];
  const W = () => (globalThis as unknown as { window: Record<string, unknown> & Record<string, (e: unknown) => void> }).window;

  describe(`${cfg.product.name} native speech bridge (web half)`, () => {
    beforeEach(() => {
      posted.length = 0;
      (globalThis as unknown as { window: unknown }).window = {
        [flag]: true,
        ReactNativeWebView: { postMessage: (s: string) => posted.push(JSON.parse(s) as Posted) },
      };
    });
    afterEach(() => {
      delete (globalThis as unknown as { window?: unknown }).window;
    });

    it("is available only when the app injected the flag and can carry messages", () => {
      const m = createNativeSpeech(cfg);
      expect(m.available()).toBe(true);
      W()[flag] = false as never;
      expect(m.available()).toBe(false);
    });

    it("asks the app to listen and replays interim + final results in Web Speech shape", () => {
      const m = createNativeSpeech(cfg);
      const rec = m.createRecognition();
      rec.lang = "en-US";
      rec.continuous = true;
      const seen: Array<{ resultIndex: number; texts: string[]; finals: boolean[] }> = [];
      rec.onresult = (e) => seen.push({ resultIndex: e.resultIndex, texts: e.results.map((r) => r[0].transcript), finals: e.results.map((r) => r.isFinal) });
      let ended = 0;
      rec.onend = () => ended++;
      rec.start();
      expect(posted).toHaveLength(1);
      expect(posted[0]).toMatchObject({ type: `${pre}:speech`, action: "start", lang: "en-US", continuous: true, interimResults: true });
      const id = posted[0].id;
      const send = W()[cb];
      send({ kind: "start", id });
      send({ kind: "result", id, transcript: "no", isFinal: false });
      send({ kind: "result", id, transcript: "no thanks", isFinal: false });
      send({ kind: "result", id, transcript: "No thanks.", isFinal: true, confidence: 0.9 });
      send({ kind: "end", id });
      expect(seen).toEqual([
        { resultIndex: 0, texts: ["no"], finals: [false] },
        { resultIndex: 0, texts: ["no thanks"], finals: [false] },
        { resultIndex: 0, texts: ["No thanks."], finals: [true] },
      ]);
      expect(ended).toBe(1);
      rec.stop();
      expect(posted).toHaveLength(1);
      send({ kind: "result", id, transcript: "ghost", isFinal: true });
      expect(seen).toHaveLength(3);
    });

    it("surfaces the app's error with the Web Speech code and ends once", () => {
      const rec = createNativeSpeech(cfg).createRecognition();
      const errors: string[] = [];
      let ended = 0;
      rec.onerror = (e) => errors.push(e.error);
      rec.onend = () => ended++;
      rec.start();
      const id = posted[0].id;
      W()[cb]({ kind: "error", id, error: "not-allowed", message: "denied" });
      W()[cb]({ kind: "end", id });
      expect(errors).toEqual(["not-allowed"]);
      expect(ended).toBe(1);
    });

    it("stop and abort forward to the app for the live recognizer only", () => {
      const rec = createNativeSpeech(cfg).createRecognition();
      rec.stop();
      expect(posted).toHaveLength(0);
      rec.start();
      rec.stop();
      rec.abort();
      expect(posted.map((p) => p.action)).toEqual(["start", "stop", "abort"]);
      expect(new Set(posted.map((p) => p.id)).size).toBe(1);
    });

    it("permission round-trips through the app", async () => {
      const p = createNativeSpeech(cfg).requestPermission(1000);
      expect(posted[0]).toMatchObject({ action: "permission" });
      W()[cb]({ kind: "permission", id: posted[0].id, granted: true });
      await expect(p).resolves.toBe(true);
    });

    it("without the bridge, permission is false and start errors out cleanly", async () => {
      W()[flag] = false as never;
      const m = createNativeSpeech(cfg);
      await expect(m.requestPermission()).resolves.toBe(false);
      const rec = m.createRecognition();
      const got: string[] = [];
      rec.onerror = (e) => got.push(e.error);
      let ended = 0;
      rec.onend = () => ended++;
      rec.start();
      await new Promise((r) => setTimeout(r, 0));
      expect(got).toEqual(["not-supported"]);
      expect(ended).toBe(1);
      expect(posted).toHaveLength(0);
    });
  });
}

describe("engine order: native → server → Web Speech", () => {
  it("the app's recognizer always wins", () => {
    expect(chooseSpeechEngine({ nativeAvailable: true, serverSupported: true, webSpeechAvailable: true, preferServer: true })).toBe("native");
  });
  it("an Apple WebView (decoy Web Speech) or no Web Speech goes to the server", () => {
    expect(chooseSpeechEngine({ nativeAvailable: false, serverSupported: true, webSpeechAvailable: true, preferServer: true })).toBe("server");
    expect(chooseSpeechEngine({ nativeAvailable: false, serverSupported: true, webSpeechAvailable: false, preferServer: false })).toBe("server");
  });
  it("a real browser uses Web Speech; nothing at all is null", () => {
    expect(chooseSpeechEngine({ nativeAvailable: false, serverSupported: true, webSpeechAvailable: true, preferServer: false })).toBe("web");
    expect(chooseSpeechEngine({ nativeAvailable: false, serverSupported: false, webSpeechAvailable: true, preferServer: true })).toBe("web");
    expect(chooseSpeechEngine({ nativeAvailable: false, serverSupported: false, webSpeechAvailable: false, preferServer: false })).toBeNull();
  });
});

describe("Apple WebView detection (iPad presents a Mac UA)", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("AppleWebKit without Safari/ prefers server recognition, iPad-as-Mac included", () => {
    expect(preferServerRecognition("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) AgentShiftApp/1.0")).toBe(true);
    vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148" });
    expect(preferServerRecognition()).toBe(true);
  });
  it("Safari and Chrome do not", () => {
    expect(preferServerRecognition("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15")).toBe(false);
    expect(preferServerRecognition("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36")).toBe(false);
  });
});

describe("server transcription gates (never transcribe silence)", () => {
  it("never transcribes silence, a cancel, or a near-empty blob", () => {
    expect(shouldTranscribe({ aborted: true, bytes: 50_000, sawSignal: true, peak: 0.05 })).toBe(false);
    expect(shouldTranscribe({ aborted: false, bytes: 3_999, sawSignal: true, peak: 0.05 })).toBe(false);
    expect(shouldTranscribe({ aborted: false, bytes: 50_000, sawSignal: true, peak: 0.0029 })).toBe(false);
  });
  it("sends quiet speech and a suspended analyser to the server", () => {
    expect(shouldTranscribe({ aborted: false, bytes: 4_000, sawSignal: true, peak: 0.003 })).toBe(true);
    expect(shouldTranscribe({ aborted: false, bytes: 50_000, sawSignal: false, peak: 0 })).toBe(true);
  });
  it("drops one-letter scribe output from breath and silence", () => {
    expect(cleanTranscript(".")).toBe("");
    expect(cleanTranscript(" a. ")).toBe("");
    expect(cleanTranscript(undefined)).toBe("");
    expect(cleanTranscript(" Call Maria back ")).toBe("Call Maria back");
    expect(cleanTranscript("OK")).toBe("OK");
  });
});
