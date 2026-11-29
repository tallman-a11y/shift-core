/**
 * Native speech bridge, the app half.
 *
 * Apple exposes SpeechRecognition only in Safari; in a WKWebView it is a decoy (Apple
 * WebView law #2). The app has Apple's / Android's recognizer natively
 * (expo-speech-recognition), so the web canvas asks the app to listen and gets interim +
 * final text streamed back.
 *
 * Protocol (<p> = the bridge prefix, e.g. "rs"):
 *   app → page flag  window.__<P>_SPEECH = true      (injected before content loads)
 *   page → app       {type:"<p>:speech", action:"start", id, lang?, interimResults?, continuous?}
 *                    {type:"<p>:speech", action:"stop"|"abort"|"permission", id}
 *   app → page       window.__<p>Speech({kind:"start"|"result"|"end"|"error"|"permission", id, ...})
 *
 * One recognizer at a time: a new "start" aborts the previous session, and the previous
 * session's id gets an "end" so the page's recognizer settles.
 *
 * Silence guard (on by default; config speech.silenceGuard): transcripts with fewer than
 * 2 letters are never forwarded, and a session that heard nothing real ends with error
 * "no-speech" (the Web Speech code) so a conversation loop never answers breath.
 *
 * Source: FundShift fix/review c5548fa8 lib/speechBridge.ts (RealShift 11/07 + the
 * silence guard), prefix-driven. expo-speech-recognition is loaded lazily, so a binary
 * without it gets speechBridgeAvailable() === false instead of a crash at import.
 */
import { requireOptionalNativeModule } from "expo";
import { isMeaningfulTranscript, speechEventJs } from "./transcript.js";
let mod;
function speechModule() {
    if (mod !== undefined)
        return mod;
    mod = null;
    try {
        if (requireOptionalNativeModule("ExpoSpeechRecognition")) {
            // eslint-disable-next-line @typescript-eslint/no-require-imports
            mod = require("expo-speech-recognition").ExpoSpeechRecognitionModule;
        }
    }
    catch {
        mod = null;
    }
    return mod;
}
/** The module is linked and the OS has a recognizer (Simulator and some Androids don't). */
export function speechBridgeAvailable() {
    try {
        const m = speechModule();
        return !!m && typeof m.isRecognitionAvailable === "function" && m.isRecognitionAvailable();
    }
    catch {
        return false;
    }
}
export function createSpeechBridge(shell, post) {
    const M = speechModule();
    const type = shell.bridge.speech;
    const guard = shell.speech.silenceGuard;
    let active = null;
    // Did the active session forward anything real / report its own error?
    let heard = false;
    let errored = false;
    let subs = [];
    const send = (evt) => post(speechEventJs(shell.bridge.speechCallback, evt));
    const clear = () => {
        subs.forEach((s) => { try {
            s.remove();
        }
        catch { /* gone */ } });
        subs = [];
    };
    /** End the active session. `natural` = the recognizer finished on its own or was stopped (not aborted). */
    const endActive = (natural = false) => {
        const id = active;
        active = null;
        clear();
        if (!id)
            return;
        if (guard && natural && !heard && !errored)
            send({ kind: "error", id, error: "no-speech", message: "No speech was detected." });
        send({ kind: "end", id });
    };
    async function start(req) {
        if (!M) {
            send({ kind: "error", id: req.id, error: "service-not-allowed", message: "Speech recognition isn't available in this version of the app." });
            send({ kind: "end", id: req.id });
            return;
        }
        if (active) {
            try {
                M.abort();
            }
            catch { /* not running */ }
            endActive();
        }
        const id = req.id;
        const perm = await M.requestPermissionsAsync().catch(() => ({ granted: false }));
        if (!perm.granted) {
            send({ kind: "error", id, error: "not-allowed", message: "Microphone or speech recognition permission was not granted." });
            send({ kind: "end", id });
            return;
        }
        active = id;
        heard = false;
        errored = false;
        subs.push(M.addListener("start", () => { if (active === id)
            send({ kind: "start", id }); }));
        subs.push(M.addListener("result", (e) => {
            if (active !== id)
                return;
            const best = e.results?.[0];
            if (!best)
                return;
            const transcript = best.transcript ?? "";
            if (guard && !isMeaningfulTranscript(transcript))
                return; // silence guard
            heard = true;
            send({ kind: "result", id, transcript, isFinal: !!e.isFinal, confidence: typeof best.confidence === "number" ? best.confidence : undefined });
        }));
        subs.push(M.addListener("error", (e) => {
            if (active !== id)
                return;
            // expo-speech-recognition codes already mirror Web Speech ("not-allowed", "no-speech", "network", ...).
            errored = true;
            send({ kind: "error", id, error: String(e.error ?? "error"), message: e.message });
            endActive();
        }));
        subs.push(M.addListener("end", () => { if (active === id)
            endActive(true); }));
        try {
            M.start({ lang: req.lang ?? "en-US", interimResults: req.interimResults !== false, continuous: !!req.continuous });
        }
        catch (e) {
            errored = true;
            send({ kind: "error", id, error: "start-failed", message: e instanceof Error ? e.message : String(e) });
            endActive();
        }
    }
    return {
        /** Route a parsed WebView message; returns false when it isn't ours. */
        handle(msg) {
            const m = msg;
            if (!m || m.type !== type || !m.action || !m.id)
                return false;
            const id = m.id;
            switch (m.action) {
                case "start":
                    void start(m);
                    return true;
                case "stop":
                    if (active === id) {
                        try {
                            M?.stop();
                        }
                        catch {
                            endActive(true);
                        }
                    }
                    return true;
                case "abort":
                    if (active === id) {
                        try {
                            M?.abort();
                        }
                        catch { /* not running */ }
                        endActive();
                    }
                    return true;
                case "permission":
                    if (!M) {
                        send({ kind: "permission", id, granted: false });
                        return true;
                    }
                    void M.requestPermissionsAsync()
                        .then((p) => send({ kind: "permission", id, granted: !!p.granted }))
                        .catch(() => send({ kind: "permission", id, granted: false }));
                    return true;
                default:
                    return false;
            }
        },
        /** Page went away (reload, crash, unmount): stop listening, drop listeners. */
        dispose() {
            if (active) {
                try {
                    M?.abort();
                }
                catch { /* not running */ }
            }
            active = null;
            clear();
        },
    };
}
