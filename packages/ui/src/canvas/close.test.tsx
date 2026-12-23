// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { type CanvasBlock, CanvasProvider, reflowAfterClose, tileItems, useCanvas } from "./CanvasProvider";
import { DUO_GAP, PHONE_CHROME } from "./duo";

// Closing a window re-expands the ones left (Tyler 2026-12-23). Golden numbers
// by hand, desktop 1440×900 → board 1400, tallH 750:
//   1 window  → 0,0 1400×750
//   2 windows → halfW round(1380/2) = 690: 0,0 690×750 and 710,0 690×750
//   3 windows → rowH round(730/2) = 365: two 690×365 on top, one 1400×365 at y 385

const blk = (id: string, x: number, y: number, w: number, h: number, extra: Partial<CanvasBlock> = {}): CanvasBlock => ({
  id, key: id, x, y, w, h, z: 1, placed: true, ...extra,
});
const geo = (list: CanvasBlock[]) => list.map(({ id, x, y, w, h }) => ({ id, x, y, w, h }));

describe("reflowAfterClose (wide)", () => {
  it("3 user-placed windows, close 1: the 2 left fill the board side by side", () => {
    // A hand-made arrangement with a hole where the closed window was.
    const left = [blk("a", 0, 0, 500, 400), blk("b", 520, 0, 500, 400)];
    const out = reflowAfterClose(left, 1400, 900);
    expect(geo(out)).toEqual([
      { id: "a", x: 0, y: 0, w: 690, h: 750 },
      { id: "b", x: 710, y: 0, w: 690, h: 750 },
    ]);
    // Back on the default layout: the next add tiles by count again.
    expect(out.every((b) => b.placed === false)).toBe(true);
  });

  it("2 → 1: the window left takes the whole board", () => {
    const out = reflowAfterClose([blk("b", 710, 0, 690, 750)], 1400, 900);
    expect(geo(out)).toEqual([{ id: "b", x: 0, y: 0, w: 1400, h: 750 }]);
  });

  it("4 → 3 lands on the default three-window pattern, in reading order", () => {
    // 2×2 with the top-left closed: TR, BL, BR remain.
    const out = reflowAfterClose([
      blk("br", 710, 385, 690, 365), blk("tr", 710, 0, 690, 365), blk("bl", 0, 385, 690, 365),
    ], 1400, 900);
    expect(geo(out)).toEqual([
      { id: "tr", x: 0, y: 0, w: 690, h: 365 },
      { id: "bl", x: 710, y: 0, w: 690, h: 365 },
      { id: "br", x: 0, y: 385, w: 1400, h: 365 },
    ]);
  });

  it("windows keep their side: a slightly lower left window stays on the left", () => {
    const out = reflowAfterClose([blk("right", 705, 10, 690, 700), blk("left", 0, 40, 690, 700)], 1400, 900);
    expect(geo(out)).toEqual([
      { id: "left", x: 0, y: 0, w: 690, h: 750 },
      { id: "right", x: 710, y: 0, w: 690, h: 750 },
    ]);
  });

  it("the default (never placed) layout reflows exactly as before", () => {
    const tiled = tileItems([blk("a", 0, 0, 0, 0, { placed: false }), blk("b", 0, 0, 0, 0, { placed: false }), blk("c", 0, 0, 0, 0, { placed: false })], 1400, 900);
    const left = tiled.filter((b) => b.id !== "b");
    expect(geo(reflowAfterClose(left, 1400, 900))).toEqual(geo(tileItems(left, 1400, 900)));
  });

  it("keeps id, key, z, width and context", () => {
    const [out] = reflowAfterClose([blk("a", 40, 40, 300, 300, { z: 7, width: "sm", context: { deal: 1 } })], 1400, 900);
    expect(out).toMatchObject({ id: "a", key: "a", z: 7, width: "sm", context: { deal: 1 } });
  });

  it("a locked window never moves; the others fill the free space beside it", () => {
    // Locked on the left half; two stacked on the right; close the lower one.
    const lock = blk("lock", 0, 0, 690, 750, { locked: true });
    const out = reflowAfterClose([lock, blk("top", 710, 0, 690, 365)], 1400, 900);
    expect(out[0]).toBe(lock);
    expect(geo(out)).toEqual([
      { id: "lock", x: 0, y: 0, w: 690, h: 750 },
      { id: "top", x: 710, y: 0, w: 690, h: 750 },
    ]);
  });

  it("a locked quarter: the window left re-expands into the larger free band, a gutter clear of it", () => {
    // Default three with the top-left locked; close the bottom one. The free
    // space right of the lock (690×750) beats the band below it (1400×365).
    const lock = blk("lock", 0, 0, 690, 365, { locked: true, placed: false });
    const out = reflowAfterClose([lock, blk("b", 710, 0, 690, 365, { placed: false })], 1400, 900);
    expect(out[0]).toBe(lock);
    expect(geo(out)[1]).toEqual({ id: "b", x: 710, y: 0, w: 690, h: 750 });
  });

  it("no usable free space beside the locked windows: the layout is left alone", () => {
    const list = [blk("lock", 0, 0, 1400, 750, { locked: true }), blk("b", 0, 770, 1400, 300)];
    expect(reflowAfterClose(list, 1400, 900)).toBe(list);
  });

  it("only locked windows left: nothing moves", () => {
    const list = [blk("a", 40, 40, 300, 300, { locked: true })];
    expect(reflowAfterClose(list, 1400, 900)).toBe(list);
  });

  it("an empty board stays empty", () => {
    const list: CanvasBlock[] = [];
    expect(reflowAfterClose(list, 1400, 900)).toBe(list);
  });
});

describe("reflowAfterClose (phone)", () => {
  it("Duo upright: close one of two stacked, the other fills the stage", () => {
    // Duo unfolded 466×700 → board 426, visible canvas 700 − PHONE_CHROME = 480.
    const out = reflowAfterClose([blk("b", 0, 310, 426, 170, { z: 1, placed: false })], 426, 700, "phone", "duo-portrait");
    expect(geo(out)).toEqual([{ id: "b", x: 0, y: 0, w: 426, h: 700 - PHONE_CHROME }]);
  });

  it("Duo sideways: close one of two side by side, the other spans the board", () => {
    const out = reflowAfterClose([blk("b", 336, 0, 324, 246, { placed: false })], 660, 466, "phone", "duo-landscape");
    expect(geo(out)).toEqual([{ id: "b", x: 0, y: 0, w: 660, h: 466 - PHONE_CHROME }]);
  });
});

// ── The provider end to end: close → re-expand → save → next add tiles by count ──

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

let root: Root | null = null;
let host: HTMLElement | null = null;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function setViewport(w: number, h: number) {
  Object.defineProperty(window, "innerWidth", { value: w, configurable: true });
  Object.defineProperty(window, "innerHeight", { value: h, configurable: true });
}

const resolveBlock = (key: string) => (["a", "b", "c", "d"].includes(key) ? { defaultWidth: "md" as const } : null);

function mount(keys: string[], persist = false) {
  let api: ReturnType<typeof useCanvas> | null = null;
  function Probe() {
    api = useCanvas();
    return null;
  }
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(
    <CanvasProvider resolveBlock={resolveBlock} initialKeys={keys} persist={persist}>
      <Probe />
    </CanvasProvider>,
  ));
  return () => api!;
}
const byKey = (blocks: CanvasBlock[], key: string) => blocks.find((b) => b.key === key)!;
const rects = (blocks: CanvasBlock[]) => blocks.map(({ key, x, y, w, h }) => ({ key, x, y, w, h }));

describe("CanvasProvider close", () => {
  it("a user-arranged board re-expands on close, saves that layout, and the next add tiles by count", () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(() => Promise.resolve(new Response(null, { status: 204 })));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("scrollTo", vi.fn());
    setViewport(1440, 900);
    const canvas = mount(["a", "b", "c"], true);
    expect(rects(canvas().blocks)).toEqual([
      { key: "a", x: 0, y: 0, w: 690, h: 365 },
      { key: "b", x: 710, y: 0, w: 690, h: 365 },
      { key: "c", x: 0, y: 385, w: 1400, h: 365 },
    ]);

    // The user drags one: the board is now a custom arrangement.
    act(() => canvas().moveTo(byKey(canvas().blocks, "a").id, 30, 30));
    expect(byKey(canvas().blocks, "a")).toMatchObject({ x: 30, y: 30, placed: true });

    // Close the bottom window: the two left re-expand side by side (0.7.3 left the hole).
    act(() => canvas().removeBlock(byKey(canvas().blocks, "c").id));
    expect(rects(canvas().blocks)).toEqual([
      { key: "a", x: 0, y: 0, w: 690, h: 750 },
      { key: "b", x: 710, y: 0, w: 690, h: 750 },
    ]);

    // The debounced save stores the re-expanded layout.
    act(() => { vi.advanceTimersByTime(700); });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/canvas-layout");
    expect(JSON.parse(init.body as string).blocks).toEqual([
      { key: "a", x: 0, y: 0, w: 690, h: 750 },
      { key: "b", x: 710, y: 0, w: 690, h: 750 },
    ]);

    // Back on the default layout: a new window tiles by count, first = top-left.
    act(() => canvas().addBlock("d"));
    expect(rects(canvas().blocks)).toEqual([
      { key: "d", x: 0, y: 0, w: 690, h: 365 },
      { key: "a", x: 710, y: 0, w: 690, h: 365 },
      { key: "b", x: 0, y: 385, w: 1400, h: 365 },
    ]);
  });

  it("a locked window holds its place while the window left fills the space beside it", () => {
    setViewport(1440, 900);
    const canvas = mount(["a", "b", "c"]);
    const a = byKey(canvas().blocks, "a");
    act(() => canvas().toggleLock(a.id));
    act(() => canvas().removeBlock(byKey(canvas().blocks, "c").id));
    expect(rects(canvas().blocks)).toEqual([
      { key: "a", x: 0, y: 0, w: 690, h: 365 },
      { key: "b", x: 710, y: 0, w: 690, h: 750 },
    ]);
  });

  it("closing a window that is already gone changes nothing", () => {
    setViewport(1440, 900);
    const canvas = mount(["a", "b"]);
    act(() => canvas().moveTo(byKey(canvas().blocks, "a").id, 30, 30));
    const before = canvas().blocks;
    act(() => canvas().removeBlock("not-a-window"));
    expect(canvas().blocks).toBe(before);
  });

  it("Duo upright: close the focused window and the other fills the stage", () => {
    // 466×700 (fine pointer in jsdom) → duo-portrait, board 426, stage 480.
    setViewport(466, 700);
    const canvas = mount(["a", "b"]);
    expect(canvas().tier).toBe("duo-portrait");
    const [top, lower] = canvas().blocks;
    expect(lower.y).toBe(top.h + DUO_GAP);
    act(() => canvas().removeBlock(top.id));
    expect(rects(canvas().blocks)).toEqual([{ key: lower.key, x: 0, y: 0, w: 426, h: 700 - PHONE_CHROME }]);
  });
});
