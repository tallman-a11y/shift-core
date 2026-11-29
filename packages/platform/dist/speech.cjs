'use strict';

// src/shell.ts
var IOS_BROWSERS = /CriOS|FxiOS|FxIOS|EdgiOS/;
function isAppleWebViewUA(ua) {
  if (!ua) return false;
  return /AppleWebKit/.test(ua) && !/Safari\//.test(ua) && !IOS_BROWSERS.test(ua);
}

// src/speech.ts
function createNativeSpeech(config) {
  const { speechMessage, speechFlag, speechCallback } = config.shell;
  const handlers = /* @__PURE__ */ new Map();
  let installedOn = null;
  let seq = 0;
  const w = () => typeof window === "undefined" ? void 0 : window;
  const available = () => {
    const x = w();
    return !!x && x[speechFlag] === true && !!x.ReactNativeWebView;
  };
  function install() {
    const x = w();
    if (!x || installedOn === x) return;
    installedOn = x;
    x[speechCallback] = (evt) => {
      const h = evt?.id ? handlers.get(evt.id) : void 0;
      if (h) h(evt);
    };
  }
  function post(msg) {
    try {
      w()?.ReactNativeWebView?.postMessage(JSON.stringify({ type: speechMessage, ...msg }));
    } catch {
    }
  }
  function requestPermission(timeoutMs = 6e4) {
    if (!available()) return Promise.resolve(false);
    install();
    const id = `perm-${++seq}`;
    return new Promise((resolve) => {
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
  function createRecognition() {
    install();
    let id = null;
    let ended = false;
    const finals = [];
    const self = {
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
      }
    };
    function finish() {
      if (ended) return;
      ended = true;
      if (id) handlers.delete(id);
      id = null;
      self.onend?.();
    }
    function onEvent(evt) {
      switch (evt.kind) {
        case "start":
          self.onstart?.();
          return;
        case "result": {
          const r = { isFinal: evt.isFinal, 0: { transcript: evt.transcript, confidence: evt.confidence ?? -1 }, length: 1 };
          const resultIndex = finals.length;
          if (evt.isFinal) finals.push(r);
          if (self.interimResults || evt.isFinal) self.onresult?.({ resultIndex, results: [...finals, ...evt.isFinal ? [] : [r]] });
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
function preferServerRecognition(ua) {
  const u = ua ?? (typeof navigator === "undefined" ? null : navigator.userAgent);
  return isAppleWebViewUA(u);
}
function chooseSpeechEngine(env) {
  if (env.nativeAvailable) return "native";
  if (env.serverSupported && (!env.webSpeechAvailable || env.preferServer)) return "server";
  if (env.webSpeechAvailable) return "web";
  return null;
}
var MIN_BLOB_BYTES = 4e3;
var QUIET_RMS = 3e-3;
function shouldTranscribe(r) {
  if (r.aborted) return false;
  if (r.bytes < MIN_BLOB_BYTES) return false;
  if (r.sawSignal && r.peak < QUIET_RMS) return false;
  return true;
}
function cleanTranscript(raw) {
  const text = (raw ?? "").trim();
  const letters = text.replace(/[^\p{L}\p{N}]/gu, "");
  return letters.length < 2 ? "" : text;
}

exports.chooseSpeechEngine = chooseSpeechEngine;
exports.cleanTranscript = cleanTranscript;
exports.createNativeSpeech = createNativeSpeech;
exports.preferServerRecognition = preferServerRecognition;
exports.shouldTranscribe = shouldTranscribe;
