"use client";

import { type KeyboardEvent, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ShiftBar } from "../voice/ShiftBar";
import type { ShiftBarState } from "../voice/useHeyShift";
import { detectMode } from "../canvas/duo";
import { type Line, type MicChoice, hiddenStorageKey, latestWillLineId, readStoredHidden, safeLocalStorage, storeHidden } from "./concierge";

// ── <ShiftConcierge> — the host ──────────────────────────────────────────────
// Will's transcript (his latest line live-types) + the Shift box: ONE text input
// with ONE mic button, plus the two-choice microphone card. On phones it docks
// to the bottom and rides above the keyboard; on wide screens it is a column.
// Brand-neutral: colors come from the --shift-* tokens. Styles: canvas.css.
//
// Hide / pill (0.7.2, from RealShift — Angela 2026-11-20: "a button you can open
// and close so it doesn't just stay open on the screen"): "Hide" in the header
// (or Escape inside the panel) folds it into a small pill, bottom-right. The
// engine keeps running underneath; a line Will says while hidden puts a dot on
// the pill. The choice is remembered per device; a new `moment` reopens.

export interface ShiftConciergeProps {
  lines: Line[];
  barState: ShiftBarState;
  input: string;
  onInputChange: (v: string) => void;
  onSend: () => void;
  onMic: () => void;
  micChoice: MicChoice;
  onChooseMic: (c: MicChoice) => void;
  showPermission: boolean;
  muted: boolean;
  onToggleMute: () => void;
  busy?: boolean;
  /** auto: phone→dock, wide→column. auto-float: phone→dock, wide→floating card (landing pages). */
  layout?: "auto" | "auto-float" | "dock" | "column" | "float";
  speakerName?: string;
  placeholder?: string;
  /** The permission card copy (product supplies; keep it one short sentence). */
  permissionText?: string;
  /** Lines shown in the dock (phones). Column shows the whole transcript. */
  dockLines?: number;
  /** Live-type Will's latest line (off for reduced motion). */
  typewriter?: boolean;
  className?: string;

  // ── Hide / pill (0.7.2) ──
  /** A "Hide" control in the header (and Escape) folds the panel into a pill. Default true. */
  hideable?: boolean;
  /** Names the default storage key, `ash-concierge-closed:<product>`. */
  product?: string;
  /** localStorage key that remembers hidden/open per device ("1"/"0"). Default `ash-concierge-closed:<product>`; null = don't remember. */
  storageKey?: string | null;
  /** Start folded on this mount (e.g. quiet reference pages). A remembered choice still wins once mounted. */
  defaultHidden?: boolean;
  /** The moment Shift is guiding (any string). When it changes, the panel reopens. */
  moment?: string;
  /** Reopen when `moment` changes. Default true. */
  reopenOnMoment?: boolean;
  /** Pill text. Default speakerName. */
  pillLabel?: string;
  /** Light the pill's dot (e.g. a dwell nudge). It also lights by itself when Will speaks while hidden. */
  pillAttention?: boolean;
  /** The person opened the panel from the pill. */
  onOpen?: () => void;
  /** After every hidden/open change: Hide, Escape, the pill, a new moment, a remembered choice. */
  onHiddenChange?: (hidden: boolean) => void;
}

const CPS = 48; // live-type speed, chars per second

type Layout = NonNullable<ShiftConciergeProps["layout"]>;
type Mode = "dock" | "column" | "float";

function useLayout(layout: Layout): Mode {
  const wide: Mode = layout === "auto-float" ? "float" : "column";
  const [mode, setMode] = useState<Mode>(layout === "auto" || layout === "auto-float" ? wide : layout);
  useEffect(() => {
    if (layout !== "auto" && layout !== "auto-float") { setMode(layout); return; }
    const compute = () => {
      const coarse = typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
      const w = Math.min(window.innerWidth, window.visualViewport?.width ?? window.innerWidth);
      setMode(detectMode(w, window.innerHeight, coarse) === "phone" ? "dock" : wide);
    };
    compute();
    window.addEventListener("resize", compute);
    return () => window.removeEventListener("resize", compute);
  }, [layout, wide]);
  return mode;
}

// Keyboard offset for the dock: the visual viewport shrinks when the keyboard is
// up; pin the dock to its bottom edge so the Shift box stays visible.
function useKeyboardOffset(active: boolean): number {
  const [offset, setOffset] = useState(0);
  useEffect(() => {
    if (!active || typeof window === "undefined" || !window.visualViewport) return;
    const vv = window.visualViewport;
    const update = () => setOffset(Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)));
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => { vv.removeEventListener("resize", update); vv.removeEventListener("scroll", update); };
  }, [active]);
  return offset;
}

function useTyped(text: string, enabled: boolean): string {
  const [n, setN] = useState(enabled ? 0 : text.length);
  useEffect(() => {
    if (!enabled) { setN(text.length); return; }
    setN(0);
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const next = Math.min(text.length, Math.floor(((now - start) / 1000) * CPS));
      setN(next);
      if (next < text.length) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [text, enabled]);
  return text.slice(0, n);
}

export function ShiftConcierge(props: ShiftConciergeProps) {
  const {
    lines, barState, input, onInputChange, onSend, onMic, micChoice, onChooseMic, showPermission, muted, onToggleMute,
    busy = false, layout = "auto", speakerName = "Will", placeholder = "Type here, or tap the mic", permissionText,
    dockLines = 3, typewriter = true, className = "",
    hideable = true, product, storageKey, defaultHidden = false, moment, reopenOnMoment = true,
    pillLabel, pillAttention = false, onOpen, onHiddenChange,
  } = props;
  const mode = useLayout(layout);

  // ── Hide / pill ────────────────────────────────────────────────────────────
  const key = hideable ? (storageKey === undefined ? hiddenStorageKey(product) : storageKey) : null;
  const [hiddenState, setHidden] = useState(defaultHidden);
  const hidden = hideable && hiddenState;
  // The pill is portaled to <body>; the server renders nothing for it, so the
  // client's first pass must render nothing too (React #418 on RealShift's quiet
  // pages before 7f6a4c7). Storage is read after mount for the same reason.
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  // Before paint, so a remembered "hidden" never flashes the panel on the client.
  useLayoutEffect(() => {
    if (!key) return;
    const stored = readStoredHidden(safeLocalStorage(), key);
    if (stored !== null) setHidden(stored);
  }, [key]);

  // A new moment is a new flow the person started: Shift comes back to guide it.
  // In-session only; the remembered choice is not rewritten.
  const lastMoment = useRef(moment);
  useEffect(() => {
    if (moment === lastMoment.current) return;
    lastMoment.current = moment;
    if (reopenOnMoment) setHidden(false);
  }, [moment, reopenOnMoment]);

  const onHiddenChangeRef = useRef(onHiddenChange);
  useLayoutEffect(() => { onHiddenChangeRef.current = onHiddenChange; });
  const reported = useRef(hidden);
  useEffect(() => {
    if (reported.current === hidden) return;
    reported.current = hidden;
    onHiddenChangeRef.current?.(hidden);
  }, [hidden]);

  // Unread: Will spoke while hidden. Ids, not counts (the transcript is capped).
  const latestWill = latestWillLineId(lines);
  const [seenWill, setSeenWill] = useState(latestWill);
  if (!hidden && seenWill !== latestWill) setSeenWill(latestWill);
  const unread = hidden && latestWill !== null && latestWill !== seenWill;

  const kb = useKeyboardOffset(mode === "dock" && !hidden);
  const reduced = typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const last = lines[lines.length - 1];
  const lastWill = last?.who === "will" ? last : null;
  const typed = useTyped(lastWill?.text ?? "", typewriter && !reduced && !!lastWill);
  const shown = mode === "dock" ? lines.slice(-dockLines) : lines;
  const scroller = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const hideRef = useRef<HTMLButtonElement>(null);
  const pillRef = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [shown.length, typed, hidden]);

  // Choosing "I'll type" puts the cursor in the box.
  useEffect(() => { if (micChoice === "text") inputRef.current?.focus(); }, [micChoice]);

  // Focus follows the person's own Hide/open, never a restore or a new moment.
  const focusNext = useRef<"pill" | "panel" | null>(null);
  useEffect(() => {
    const target = focusNext.current;
    if (!target) return;
    focusNext.current = null;
    if (target === "pill") { pillRef.current?.focus(); return; }
    // The Shift box on wide screens; the panel's first control on phones (no surprise keyboard).
    const box = inputRef.current;
    (mode !== "dock" && box && !box.disabled ? box : hideRef.current)?.focus();
  }, [hidden, mode]);

  const hide = useCallback(() => {
    if (!hideable) return;
    focusNext.current = "pill";
    setHidden(true);
    storeHidden(safeLocalStorage(), key, true);
  }, [hideable, key]);

  const open = () => {
    focusNext.current = "panel";
    setHidden(false);
    storeHidden(safeLocalStorage(), key, false);
    onOpen?.();
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); onSend(); }
  };

  // Escape anywhere inside the panel hides it (not page-wide: the panel isn't modal).
  const onPanelKey = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== "Escape" || !hideable || e.defaultPrevented || e.nativeEvent.isComposing) return;
    e.preventDefault();
    hide();
  };

  // Fixed layouts portal to <body>: any ancestor with a transform/filter (page
  // transitions keep `filter: blur(0px)`) would otherwise become the containing
  // block and park the dock at the bottom of the DOCUMENT, not the viewport.
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  useEffect(() => { setPortalTarget(mode === "column" ? null : document.body); }, [mode]);

  if (hidden) {
    if (!mounted) return null;
    const label = pillLabel ?? speakerName;
    const name = label === speakerName ? `Open ${speakerName}` : `${label}, open ${speakerName}`;
    return createPortal(
      <>
        <button
          ref={pillRef}
          type="button"
          className="ash-cg ash-cg-pill ash-surface"
          onClick={open}
          aria-label={unread ? `${name}, new message` : name}
        >
          <span className="ash-cg-pill-bar" aria-hidden><ShiftBar state={barState} size={5} className="ash-cg-bar" /></span>
          <span className="ash-cg-pill-label">{label}</span>
          {(unread || pillAttention) && <span className="ash-cg-pill-dot" aria-hidden />}
        </button>
        <span className="ash-cg-sr" role="status">{unread ? `New message from ${speakerName}` : ""}</span>
      </>,
      document.body,
    );
  }

  const listening = barState === "listening";
  const node = (
    <aside
      className={`ash-cg ash-cg--${mode} ash-surface${className ? ` ${className}` : ""}`}
      style={mode === "dock" ? { bottom: kb } : undefined}
      aria-label={`${speakerName}, your assistant`}
      onKeyDown={hideable ? onPanelKey : undefined}
    >
      <div className="ash-cg-head">
        <ShiftBar state={barState} size={6} className="ash-cg-bar" />
        <span className="ash-cg-name">{speakerName}</span>
        <button type="button" className="ash-cg-mute" onClick={onToggleMute} aria-pressed={muted} aria-label={muted ? `Unmute ${speakerName}` : `Mute ${speakerName}`}>
          {muted ? "Voice off" : "Voice on"}
        </button>
        {hideable && (
          <button ref={hideRef} type="button" className="ash-cg-hide" onClick={hide} aria-label={`Hide ${speakerName}`} aria-keyshortcuts="Escape">
            Hide
          </button>
        )}
      </div>

      <div ref={scroller} className="ash-cg-lines" aria-live="polite" aria-relevant="additions text">
        {shown.map((l) => (
          <p key={l.id} className={`ash-cg-line ash-cg-line--${l.who}`}>
            {l === lastWill ? typed : l.text}
            {l === lastWill && typed.length < l.text.length && <span className="ash-cg-caret" aria-hidden />}
          </p>
        ))}
      </div>

      {showPermission && (
        <div className="ash-cg-perm" role="group" aria-label="How do you want to answer?">
          <p className="ash-cg-perm-text">{permissionText ?? `Answer out loud, or type below. Your choice.`}</p>
          <div className="ash-cg-perm-row">
            <button type="button" className="ash-cg-perm-btn ash-cg-perm-btn--voice" onClick={() => onChooseMic("voice")}>Use my voice</button>
            <button type="button" className="ash-cg-perm-btn" onClick={() => onChooseMic("text")}>I&apos;ll type</button>
          </div>
        </div>
      )}

      <div className="ash-cg-row">
        <button
          type="button"
          className={`ash-cg-mic${listening ? " ash-cg-mic--on" : ""}${micChoice === "denied" ? " ash-cg-mic--off" : ""}`}
          onClick={onMic}
          aria-pressed={listening}
          aria-label={listening ? "Stop listening" : micChoice === "denied" ? "Microphone blocked" : "Talk to " + speakerName}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="9" y="3" width="6" height="11" rx="3" />
            <path d="M5 11a7 7 0 0 0 14 0" />
            <path d="M12 18v3" />
            {micChoice === "denied" && <path d="M4 4l16 16" />}
          </svg>
        </button>
        <textarea
          ref={inputRef}
          className="ash-cg-input"
          rows={1}
          value={input}
          placeholder={listening ? "Listening…" : placeholder}
          onChange={(e) => onInputChange(e.target.value)}
          onKeyDown={onKey}
          disabled={busy}
          aria-label="Shift box"
        />
        <button type="button" className="ash-cg-send" onClick={onSend} disabled={busy || !input.trim()} aria-label="Send">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12h14" /><path d="M13 6l6 6-6 6" />
          </svg>
        </button>
      </div>
    </aside>
  );
  if (mode === "column") return node;
  // Until the portal target exists (first client render) keep the node in place so
  // SSR markup and the first paint still show Will's line.
  return portalTarget ? createPortal(node, portalTarget) : node;
}

export default ShiftConcierge;
