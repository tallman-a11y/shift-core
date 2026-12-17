// ── Window caps + device modes ("Duo") ───────────────────────────────────────
// Every Shift canvas holds at most a few windows at once: a 2×2 on a WIDE board
// (desktop, iPad) and "Duo" — two windows — on a PHONE. Opening one more
// EVICTS the window you touched least recently; locked windows never go. The cap
// never refuses a window: a generative canvas that said "no" would feel broken.
// It keeps the board readable and keeps WKWebView memory in check in the shells.
//
// Phones come in three TIERS (iPhone Duo, 2026-12-16 — read from the viewport,
// never the user agent, which the shells masquerade):
//   compact        a touch screen under 450 CSS px on its short side (every
//                  375–440 pt iPhone, the Duo FOLDED at 375) — ONE window.
//   duo-portrait   a touch screen 450–599 px wide, taller than it is wide (the
//                  Duo UNFOLDED at 466) — TWO windows STACKED in focus order.
//   duo-landscape  the same screen turned sideways — TWO windows SIDE BY SIDE.
// A fine-pointer window under 720 px keeps the stacked phone layout it always
// had (it is never "compact": a desktop user can still hold two windows).
//
// Pure functions, no React — shared by the provider and its tests.

export const MAX_WINDOWS = 4;
export const MAX_WINDOWS_PHONE = 2;
export const MAX_WINDOWS_COMPACT = 1;
// `mode` is the coarse split every consumer already keys on ("phone" = any Duo
// tier: no free move/resize, keys-only persistence); `tier` says which phone.
export type CanvasMode = "wide" | "phone";
export type CanvasTier = "compact" | "duo-portrait" | "duo-landscape" | "wide";
export type CanvasLimits = { wide?: number; phone?: number; compact?: number };

// Tier thresholds (CSS px of the layout viewport).
export const COMPACT_MAX_SHORT = 450;  // short side under this on a touch screen = compact
export const PHONE_MAX_SHORT = 600;    // touch short side under this = a phone, not a tablet
export const PHONE_MAX_W = 720;        // any viewport narrower than this = phone layout

// The focused Duo window takes this share of the visible canvas; the other
// stays live beneath it (tap its title to swap).
export const DUO_FOCUS_SHARE = 0.62;
// Top bar + tab bar + canvas padding on a phone — what the Duo stack subtracts
// from the viewport height so both windows fit without scrolling.
export const PHONE_CHROME = 220;
export const DUO_GAP = 12;
// The lower Duo window never shrinks past this — a title bar plus a few rows is
// still a live window, and it keeps the stack inside a Safari-sized viewport.
export const DUO_MIN_H = 160;

// Which phone tier (or "wide") a viewport is. Coarse pointer = a touch screen.
export function detectTier(innerWidth: number, innerHeight: number, coarsePointer: boolean): CanvasTier {
  const short = Math.min(innerWidth, innerHeight);
  const landscape = innerWidth > innerHeight;
  if (coarsePointer && short < COMPACT_MAX_SHORT) return "compact";
  if (innerWidth < PHONE_MAX_W || (coarsePointer && short < PHONE_MAX_SHORT)) {
    return landscape ? "duo-landscape" : "duo-portrait";
  }
  return "wide";
}

export function tierMode(tier: CanvasTier): CanvasMode {
  return tier === "wide" ? "wide" : "phone";
}

// A phone is a viewport under 720px wide (every portrait phone), or a touch
// device whose shorter edge is under 600px (a phone held sideways). A narrow
// desktop window keeps the single-column phone layout.
export function detectMode(innerWidth: number, innerHeight: number, coarsePointer: boolean): CanvasMode {
  return tierMode(detectTier(innerWidth, innerHeight, coarsePointer));
}

// Accepts a tier or the coarse mode: "phone" alone means a two-window Duo.
export function maxWindowsFor(tier: CanvasTier | CanvasMode, limits?: CanvasLimits): number {
  const n = tier === "wide" ? limits?.wide ?? MAX_WINDOWS
    : tier === "compact" ? limits?.compact ?? MAX_WINDOWS_COMPACT
    : limits?.phone ?? MAX_WINDOWS_PHONE;
  return Math.max(1, Math.floor(n));
}

type Capped = { id: string; z: number; locked?: boolean };

// Evict the least-recently-touched UNLOCKED windows (lowest z) until the list
// fits `max` slots. `keepId` — the window being added or focused — is never a
// victim. When only locked windows remain the cap yields: the user pinned them
// on purpose, so the board overflows rather than losing a pin.
export function capList<T extends Capped>(list: T[], max: number, keepId?: string): T[] {
  let out = list;
  while (out.length > max) {
    const victim = out
      .filter((b) => !b.locked && b.id !== keepId)
      .sort((a, b) => a.z - b.z)[0];
    if (!victim) break;
    out = out.filter((b) => b.id !== victim.id);
  }
  return out;
}

type Tiled = { z: number; x: number; y: number; w: number; h: number; placed?: boolean };

// Duo (phone) layout, in FOCUS order — the most recently touched window first.
//   portrait / compact: windows STACK, the focused one on top with DUO_FOCUS_SHARE
//     of the visible canvas, the other live beneath it. (Compact normally holds
//     one window; locks can keep extras, and they stack the same way.)
//   landscape: windows sit SIDE BY SIDE, equal columns, full visible height, the
//     focused one on the left.
// More than two only when locks hold extras; they share the rest. Returns the
// list in focus order so persistence and restore follow it, and clears
// `placed` — on a phone there is no free arrangement to keep.
export function tileDuo<T extends Tiled>(items: T[], boardW: number, boardH: number, tier: CanvasTier = "duo-portrait"): T[] {
  const n = items.length;
  if (n === 0) return items;
  const sorted = [...items].sort((a, b) => b.z - a.z);
  if (tier === "duo-landscape") {
    const availH = Math.max(DUO_MIN_H, boardH - PHONE_CHROME);
    const colW = Math.max(1, Math.round((boardW - DUO_GAP * (n - 1)) / n));
    return sorted.map((it, i) => ({ ...it, x: i * (colW + DUO_GAP), y: 0, w: colW, h: availH, placed: false }));
  }
  const availH = Math.max(DUO_MIN_H * 2 + DUO_GAP, boardH - PHONE_CHROME);
  if (n === 1) return [{ ...sorted[0], x: 0, y: 0, w: boardW, h: availH, placed: false }];
  // The stack always fits availH: when the lower window would drop under its
  // floor, the focused window gives up the difference instead.
  const minRest = (DUO_MIN_H + DUO_GAP) * (n - 1);
  const focusH = Math.max(DUO_MIN_H, Math.min(Math.round(availH * DUO_FOCUS_SHARE), availH - minRest));
  const restH = Math.max(DUO_MIN_H, Math.round((availH - focusH - DUO_GAP * (n - 1)) / (n - 1)));
  let y = 0;
  return sorted.map((it, i) => {
    const h = i === 0 ? focusH : restH;
    const out = { ...it, x: 0, y, w: boardW, h, placed: false };
    y += h + DUO_GAP;
    return out;
  });
}

// True when two layouts put every window at the same place — lets a resize
// pass hand back the SAME array so React (and the persist layer) see no change.
export function sameGeometry<T extends Tiled & { id: string }>(a: T[], b: T[]): boolean {
  if (a.length !== b.length) return false;
  const byId = new Map(b.map((x) => [x.id, x]));
  return a.every((x) => {
    const y = byId.get(x.id);
    return !!y && x.x === y.x && x.y === y.y && x.w === y.w && x.h === y.h;
  });
}
