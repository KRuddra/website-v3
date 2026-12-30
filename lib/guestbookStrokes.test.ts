import { describe, expect, it } from "vitest";
import type { Stroke } from "@/types/guestbook";
import { appendPoint, hasInk, pointToCanvas, thinStroke, replayTimings, replayTotalMs, strokeLength, strokePath, totalPoints } from "./guestbookStrokes";

describe("thinStroke", () => {
  it("drops points closer than 4 units to the previous kept point, measured from the kept one", () => {
    // 102 and 103 are close to 100; 104 is 4 from 100 and stays; 106 is only 2 from 104.
    const thinned = thinStroke({ pen: "red", size: 1, points: [100, 100, 102, 100, 103, 100, 104, 100, 106, 100, 108, 100] });
    expect(thinned.points).toEqual([100, 100, 104, 100, 108, 100]);
  });

  it("gives the same result as drawing the points one by one with appendPoint", () => {
    const raw: number[] = [];
    for (let i = 0; i < 300; i++) raw.push(500 + Math.round(Math.sin(i / 5) * 40), 300 + Math.round(Math.cos(i / 7) * 30));
    let drawn: Stroke = { pen: "black", size: 1, points: [] };
    for (let i = 0; i < raw.length; i += 2) drawn = appendPoint(drawn, raw[i]!, raw[i + 1]!);
    expect(thinStroke({ pen: "black", size: 1, points: raw }).points).toEqual(drawn.points);
  });

  it("keeps a single-point dot and returns the same object when nothing is dropped", () => {
    const dot: Stroke = { pen: "blue", size: 1, points: [5, 5] };
    expect(thinStroke(dot)).toBe(dot);
    const spread: Stroke = { pen: "blue", size: 1, points: [0, 0, 10, 0, 20, 0] };
    expect(thinStroke(spread)).toBe(spread);
  });

  it("drops a close last point and collapses a stroke of identical points to a dot", () => {
    expect(thinStroke({ pen: "red", size: 1, points: [0, 0, 50, 0, 51, 0] }).points).toEqual([0, 0, 50, 0]);
    expect(thinStroke({ pen: "red", size: 1, points: [7, 7, 7, 7, 7, 7] }).points).toEqual([7, 7]);
  });

  it("leaves an odd-length stroke alone for validation to refuse", () => {
    const odd: Stroke = { pen: "red", size: 1, points: [1, 2, 3] };
    expect(thinStroke(odd)).toBe(odd);
  });
});

const empty: Stroke = { pen: "blue", size: 1, points: [] };

describe("appendPoint", () => {
  it("clamps to the canvas and rounds", () => {
    expect(appendPoint(empty, -20, 900.4).points).toEqual([0, 750]);
    expect(appendPoint(empty, 1200, 10.6).points).toEqual([1000, 11]);
  });

  it("drops points closer than 4 units to the last kept point", () => {
    const one = appendPoint(empty, 100, 100);
    expect(appendPoint(one, 102, 102)).toBe(one);
    expect(appendPoint(one, 104, 100).points).toEqual([100, 100, 104, 100]);
  });

  it("stops at the per-stroke cap", () => {
    const full: Stroke = { pen: "red", size: 1, points: Array.from({ length: 4000 }, (_, i) => i) };
    expect(appendPoint(full, 900, 700)).toBe(full);
  });

  it("stops when the drawing's point budget is spent", () => {
    expect(appendPoint(empty, 10, 10, 0)).toBe(empty);
  });

  it("keeps the pen", () => {
    expect(appendPoint(empty, 1, 1).pen).toBe("blue");
  });
});

describe("strokePath", () => {
  it("draws one point as a zero-length line so the round cap makes a dot", () => {
    expect(strokePath({ pen: "black", size: 1, points: [10, 20] })).toBe("M 10 20 l 0.01 0");
  });

  it("draws two points as a line", () => {
    expect(strokePath({ pen: "black", size: 1, points: [10, 20, 30, 40] })).toBe("M 10 20 L 30 40");
  });

  it("curves through midpoints for many points", () => {
    expect(strokePath({ pen: "black", size: 1, points: [0, 0, 10, 0, 20, 10] })).toBe("M 0 0 Q 10 0 15 5 L 20 10");
  });

  it("is empty for no points", () => {
    expect(strokePath(empty)).toBe("");
  });
});

describe("strokeLength and totalPoints", () => {
  it("sums segment lengths", () => {
    expect(strokeLength({ pen: "black", size: 1, points: [0, 0, 3, 4, 3, 10] })).toBe(11);
    expect(strokeLength({ pen: "black", size: 1, points: [5, 5] })).toBe(0);
  });

  it("counts points across strokes", () => {
    expect(totalPoints([{ pen: "black", size: 1, points: [1, 1, 2, 2] }, { pen: "red", size: 1, points: [3, 3] }])).toBe(3);
  });
});

describe("replayTimings", () => {
  const line = (length: number): Stroke => ({ pen: "black", size: 1, points: [0, 0, length, 0] });

  it("gives longer strokes longer durations", () => {
    const [a, b] = replayTimings([line(240), line(480)]);
    expect(b!.durationMs).toBeGreaterThan(a!.durationMs);
    expect(b!.durationMs / a!.durationMs).toBeCloseTo(2, 0);
  });

  it("gives each stroke at least 80ms and a 60ms gap when it fits", () => {
    const [dot, next] = replayTimings([{ pen: "black", size: 1, points: [5, 5] }, line(120)]);
    expect(dot).toEqual({ delayMs: 0, durationMs: 80 });
    expect(next!.delayMs).toBe(140);
  });

  it("scales the whole thing to fit in 2400ms", () => {
    const many = Array.from({ length: 50 }, () => line(900));
    expect(replayTotalMs(replayTimings(many))).toBeLessThanOrEqual(2400);
    expect(replayTotalMs(replayTimings(many))).toBeGreaterThan(2300);
  });

  it("returns nothing for no strokes", () => {
    expect(replayTimings([])).toEqual([]);
  });
});

describe("pointToCanvas", () => {
  it("maps through the rect, so scaling does not matter", () => {
    const rect = { left: 10, top: 20, width: 138, height: 103.5 };
    expect(pointToCanvas(10 + 69, 20 + 51.75, rect)).toEqual({ x: 500, y: 375 });
  });

  it("returns the origin for a degenerate rect", () => {
    expect(pointToCanvas(5, 5, { left: 0, top: 0, width: 0, height: 0 })).toEqual({ x: 0, y: 0 });
  });
});

describe("hasInk", () => {
  it("is false for no strokes and for eraser strokes alone, true once any stroke is ink", () => {
    expect(hasInk([])).toBe(false);
    expect(hasInk([{ pen: "eraser", size: 2, points: [1, 1] }])).toBe(false);
    expect(hasInk([{ pen: "eraser", size: 2, points: [1, 1] }, { pen: "grey", size: 1, points: [1, 1] }])).toBe(true);
  });
});

describe("appendPoint keeps the stroke's pen and size", () => {
  it("carries both through every added point", () => {
    const first = appendPoint({ pen: "purple", size: 3, points: [] }, 10, 10);
    const next = appendPoint(first, 50, 50);
    expect(next).toMatchObject({ pen: "purple", size: 3, points: [10, 10, 50, 50] });
  });
});

describe("thinStroke keeps the stroke's pen and size", () => {
  it("carries both through thinning", () => {
    const thinned = thinStroke({ pen: "eraser", size: 2, points: [10, 10, 11, 11, 60, 60] });
    expect(thinned).toMatchObject({ pen: "eraser", size: 2, points: [10, 10, 60, 60] });
  });
});
