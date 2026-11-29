import { createRequire } from "node:module";
import { describe, expect, test } from "vitest";
import { decideCanvasHome, isMeaningfulTranscript, parseInline, parseMarkdownLite, speechEventJs, tabletFrom } from "../src/index.js";
import { formatBundleLabel } from "../src/telemetry-label.js";
import { shouldReload } from "../src/updates-rules.js";

describe("silence guard", () => {
  test("fewer than two letters is nothing", () => {
    for (const t of ["", null, undefined, " ", "a", "1 2 3", "…", "I."]) expect(isMeaningfulTranscript(t), String(t)).toBe(false);
    for (const t of ["ok", "Hey Shift", "sí", "日本"]) expect(isMeaningfulTranscript(t), t).toBe(true);
  });
  test("speech events reach only the page's callback", () => {
    expect(speechEventJs("__rsSpeech", { kind: "end", id: "1" })).toBe('window.__rsSpeech && window.__rsSpeech({"kind":"end","id":"1"}); true;');
  });
});

describe("Duo decision", () => {
  test("tablets always; phones only with PHONE_DUO", () => {
    expect(decideCanvasHome(false, true)).toBe(true);
    expect(decideCanvasHome(false, false)).toBe(false);
    expect(decideCanvasHome(true, false)).toBe(true);
  });
  test("tablet detection: expo-device first, then isPad, then the short side on Android", () => {
    expect(tabletFrom({ os: "ios", isPad: false, width: 1024, height: 1366, deviceType: "tablet" })).toBe(true);
    expect(tabletFrom({ os: "ios", isPad: true, width: 390, height: 844, deviceType: "phone" })).toBe(false);
    expect(tabletFrom({ os: "ios", isPad: true, width: 1024, height: 1366, deviceType: null })).toBe(true);
    expect(tabletFrom({ os: "android", width: 412, height: 915 })).toBe(false);
    expect(tabletFrom({ os: "android", width: 1280, height: 800 })).toBe(true);
  });
});

describe("markdown-lite", () => {
  test("headings, bullets, numbers, rules, paragraphs", () => {
    const blocks = parseMarkdownLite("## How it works\n\n**Off-Market Finder** finds deals.\n- one\n* two\n1. first\n2) second\n---\nlast line\nsecond line");
    expect(blocks.map((b) => b.t)).toEqual(["h", "p", "li", "li", "li", "li", "p"]);
    expect(blocks[0]).toEqual({ t: "h", level: 2, inline: [{ t: "text", s: "How it works" }] });
    expect(blocks[4]).toMatchObject({ marker: "1." });
    expect(blocks[6]).toEqual({ t: "p", inline: [{ t: "text", s: "last line\nsecond line" }] });
  });
  test("inline: bold, italic, code, links keep the label", () => {
    expect(parseInline("a **b** _c_ *d* `e` [f](https://x)")).toEqual([
      { t: "text", s: "a " }, { t: "bold", s: "b" }, { t: "text", s: " " }, { t: "italic", s: "c" }, { t: "text", s: " " },
      { t: "italic", s: "d" }, { t: "text", s: " " }, { t: "code", s: "e" }, { t: "text", s: " f" },
    ]);
  });
  test("raw markdown never prints its markers", () => {
    const flat = parseMarkdownLite("## Title\n**bold** and `code`").flatMap((b) => b.inline.map((i) => i.s)).join("");
    expect(flat).not.toMatch(/[#*`]/);
  });
});

describe("telemetry + updates (pure halves)", () => {
  test("bundle label", () => {
    expect(formatBundleLabel("1.1.1", null, true)).toBe("1.1.1 · embedded build");
    expect(formatBundleLabel("1.1.1", "6bd2322e-aaaa", false, new Date("2026-09-27T12:00:00Z"))).toBe("1.1.1 · update 6bd2322e · Sep 27");
    expect(formatBundleLabel(undefined, "abc", true)).toBe("? · embedded build");
  });
  test("reload into a fetched update that is new, or not the running one", () => {
    expect(shouldReload(null, "a")).toBe(false);
    expect(shouldReload({ isNew: true }, "a")).toBe(true);
    expect(shouldReload({ isNew: false, manifest: { id: "b" } }, "a")).toBe(true);
    expect(shouldReload({ isNew: false, manifest: { id: "a" } }, "a")).toBe(false);
    expect(shouldReload({ isNew: false, manifest: {} }, "a")).toBe(false);
  });
});

describe("config plugin", () => {
  const require = createRequire(import.meta.url);
  const plugin = require("../app.plugin.cjs") as { applyShellInfoPlist: (p: Record<string, unknown>, o: Record<string, unknown>) => Record<string, unknown> };
  test("fills the missing purpose strings, never overwrites a specific one", () => {
    const out = plugin.applyShellInfoPlist({ NSCameraUsageDescription: "Take a photo of a document to upload it to a deal." }, { productName: "FundShift" });
    expect(out.NSCameraUsageDescription).toBe("Take a photo of a document to upload it to a deal.");
    expect(out.NSMicrophoneUsageDescription).toBe("Allow FundShift to use your microphone for voice input to Hey Shift.");
    expect(out.NSSpeechRecognitionUsageDescription).toContain("FundShift");
    expect(out.NSPhotoLibraryUsageDescription).toContain("FundShift");
    expect(out.ITSAppUsesNonExemptEncryption).toBe(false);
  });
  test("custom copy and capability lists; bad input throws", () => {
    const out = plugin.applyShellInfoPlist({}, { productName: "GroundShift", capabilities: ["location"], strings: { location: "<Product> uses your location for the route." } });
    expect(out).toEqual({ NSLocationWhenInUseUsageDescription: "GroundShift uses your location for the route.", ITSAppUsesNonExemptEncryption: false });
    expect(() => plugin.applyShellInfoPlist({}, {})).toThrow();
    expect(() => plugin.applyShellInfoPlist({}, { productName: "X", capabilities: ["teleport"] })).toThrow();
  });
});
