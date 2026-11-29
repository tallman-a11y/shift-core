import { describe, expect, it } from "vitest";
import { type CanvasBlock, FIT_H_TOL, fitToBoard, tileItems } from "./CanvasProvider";

// Golden numbers, by hand. Boards are the engine's measure: board width =
// viewport − 40, tallH(boardH) = boardH − 150.
//   desktop 1440×900       → board 1400, tallH 750
//   iPad 13" portrait      → 1032×1376 → board 992,  tallH 1226
//   iPad 13" landscape     → 1376×1032 → board 1336, tallH 882

const blk = (id: string, x: number, y: number, w: number, h: number, placed = true): CanvasBlock => ({
  id, key: id, x, y, w, h, z: 1, placed,
});
const geo = (list: CanvasBlock[]) => list.map(({ x, y, w, h }) => ({ x, y, w, h }));

describe("fitToBoard", () => {
  it("a full-screen desktop window restored on an iPad portrait fills the board (no 40% gap)", () => {
    // Saved on desktop: one window 1400×750. Width 992/1400; height 1226/750.
    const out = fitToBoard([blk("a", 0, 0, 1400, 750)], 992, 1376);
    expect(geo(out)).toEqual([{ x: 0, y: 0, w: 992, h: 1226 }]);
  });

  it("a side-by-side desktop pair keeps its arrangement and fills the portrait board", () => {
    // Desktop default pair: halfW round(1380/2) = 690 → x 0 and 710, h 750.
    // sx = 992/1400 = 0.708571…: w round(488.91) = 489, x round(503.09) = 503.
    // sy = 1226/750 = 1.634666…: h round(1226.0) = 1226.
    const out = fitToBoard([blk("a", 0, 0, 690, 750), blk("b", 710, 0, 690, 750)], 992, 1376);
    expect(geo(out)).toEqual([
      { x: 0, y: 0, w: 489, h: 1226 },
      { x: 503, y: 0, w: 489, h: 1226 },
    ]);
  });

  it("the default (never user-placed) layout re-tiles on rotation, both ways", () => {
    // Landscape default: one window 1336×882 → portrait: 992×1226.
    const land = [blk("a", 0, 0, 1336, 882, false)];
    expect(geo(fitToBoard(land, 992, 1376))).toEqual([{ x: 0, y: 0, w: 992, h: 1226 }]);
    // Portrait default → landscape: 1336×882 (no longer taller than the screen).
    const port = [blk("a", 0, 0, 992, 1226, false)];
    expect(geo(fitToBoard(port, 1336, 1032))).toEqual([{ x: 0, y: 0, w: 1336, h: 882 }]);
  });

  it("a height-only change within the tolerance (iOS toolbar) keeps the same layout", () => {
    const list = [blk("a", 0, 0, 992, 1226, false)];
    // 60px shorter board → tallH 1166, a 60px difference ≤ FIT_H_TOL.
    expect(60).toBeLessThanOrEqual(FIT_H_TOL);
    expect(fitToBoard(list, 992, 1316)).toBe(list);
    // A real change (rotation-sized) does re-tile.
    expect(fitToBoard(list, 992, 1032)).not.toBe(list);
  });

  it("a user arrangement that filled the previous board is mapped onto the new one on rotation", () => {
    // Portrait 992 → landscape 1336: sx 1336/992; it filled tallH(1376) = 1226,
    // so sy = 882/1226 and the window comes out 1336×882.
    const out = fitToBoard([blk("a", 0, 0, 992, 1226)], 1336, 1032, { w: 992, h: 1376 });
    expect(geo(out)).toEqual([{ x: 0, y: 0, w: 1336, h: 882 }]);
  });

  it("a small placed window that never reached the edge is left exactly where it is", () => {
    const list = [blk("a", 40, 40, 400, 300)];
    expect(fitToBoard(list, 992, 1376, { w: 1400, h: 900 })).toBe(list);
    expect(fitToBoard(list, 992, 1376)).toBe(list);
  });

  it("a stacked (multi-row) restore taller than the board is never squashed (the board scrolls)", () => {
    // Two rows: bottom 1520 > 1226. sx = 992/1400; sy = 1 (no stretch, no shrink).
    // w round(1400 × 0.708571) = 992; second row y stays 770.
    const out = fitToBoard([blk("a", 0, 0, 1400, 750), blk("b", 0, 770, 1400, 750)], 992, 1376);
    expect(geo(out)).toEqual([{ x: 0, y: 0, w: 992, h: 750 }, { x: 0, y: 770, w: 992, h: 750 }]);
  });

  it("a one-row layout saved on an iPad portrait restores on a desktop at the screen's height", () => {
    // Saved 992×1226 (iPad portrait); desktop board 1400, tallH(900) = 750.
    // Narrower than the board, so x/w stay; 1226 > 750 + FIT_H_TOL → h = 750.
    const out = fitToBoard([blk("a", 0, 0, 992, 1226)], 1400, 900);
    expect(geo(out)).toEqual([{ x: 0, y: 0, w: 992, h: 750 }]);
    // A side-by-side pair from the iPad: both rows fit the height (sy = 750/1226).
    // h round(1226 × 0.611745) = 750.
    const pair = fitToBoard([blk("a", 0, 0, 486, 1226), blk("b", 506, 0, 486, 1226)], 1400, 900);
    expect(geo(pair)).toEqual([{ x: 0, y: 0, w: 486, h: 750 }, { x: 506, y: 0, w: 486, h: 750 }]);
  });

  it("a one-row restore within the tolerance of the screen's height is left alone", () => {
    const list = [blk("a", 0, 0, 992, 800)]; // 800 ≤ 750 + 80
    expect(fitToBoard(list, 1400, 900)).toBe(list);
  });

  it("past a 1.5× overflow it re-tiles cleanly instead of scaling", () => {
    // 3220 > 992 × 1.5. Default pair on 992×1376: halfW round(972/2) = 486, h 1226.
    const out = fitToBoard([blk("a", 0, 0, 1600, 700), blk("b", 1620, 0, 1600, 700)], 992, 1376);
    expect(geo(out)).toEqual(geo(tileItems([blk("a", 0, 0, 0, 0), blk("b", 0, 0, 0, 0)], 992, 1376)));
    expect(geo(out)).toEqual([
      { x: 0, y: 0, w: 486, h: 1226 },
      { x: 506, y: 0, w: 486, h: 1226 },
    ]);
  });

  it("returns the same reference when nothing changes", () => {
    const list = [blk("a", 0, 0, 992, 1226)];
    expect(fitToBoard(list, 992, 1376)).toBe(list);
    expect(fitToBoard([], 992, 1376)).toEqual([]);
  });
});
