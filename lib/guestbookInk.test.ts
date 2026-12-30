import { describe, expect, it } from "vitest";
import type { Stroke } from "@/types/guestbook";
import { pagePolygon } from "./__fixtures__/pagePaint";
import { PLAIN_OPTIONS, INK_OPTIONS, MASK_EXTRA_WIDTH, inkPath, maskGeometry, outlineToPath, strokeBox, strokeShape } from "./guestbookInk";
import { ERASER_WIDTHS, PEN_WIDTHS, strokeWidthOf } from "./guestbookPens";

/** Every number in a path, in order. */
function numbers(d: string): number[] {
  return (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
}

/** The extent of the outline's points: every number pair of an M/Q path (a dot's arcs are checked apart). */
function extent(d: string): { width: number; height: number } {
  const n = numbers(d);
  const xs = n.filter((_, i) => i % 2 === 0);
  const ys = n.filter((_, i) => i % 2 === 1);
  return { width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
}

const wave = (pen: Stroke["pen"], size: Stroke["size"], count = 60): Stroke => {
  const points: number[] = [];
  for (let i = 0; i < count; i++) points.push(100 + i * 8, Math.round(300 + 80 * Math.sin(i / 4)));
  return { pen, size, points };
};

/** A straight horizontal stroke with a point every `step` units. */
function line(pen: Stroke["pen"], size: Stroke["size"], from: number, to: number, step: number): Stroke {
  const points: number[] = [];
  for (let x = from; x <= to; x += step) points.push(x, 300);
  return { pen, size, points };
}

describe("inkPath", () => {
  it("is a closed, fillable path for a multi-point stroke", () => {
    const d = inkPath(wave("black", 2));
    expect(d.startsWith("M")).toBe(true);
    expect(d.trimEnd().endsWith("Z")).toBe(true);
    expect(d).toContain("Q");
    expect(d.match(/M/g)).toHaveLength(1);
    expect(numbers(d).every(Number.isFinite)).toBe(true);
  });

  it("draws a single point as a dot (a circle of two arcs) of the stroke's full width", () => {
    for (const size of [1, 2, 3] as const) {
      const d = inkPath({ pen: "red", size, points: [500, 400] });
      expect(d.trimEnd().endsWith("Z")).toBe(true);
      expect(d.match(/a/g)).toHaveLength(2);
      // It starts at the circle's left edge, half a width from the point, and each arc spans the full width.
      expect(numbers(d).slice(0, 2)).toEqual([500 - PEN_WIDTHS[size] / 2, 400]);
      expect(numbers(d)).toContain(PEN_WIDTHS[size]);
    }
  });

  it("draws an eraser tap as a dot of the eraser's width", () => {
    const d = inkPath({ pen: "eraser", size: 3, points: [500, 400] });
    expect(numbers(d)[0]).toBe(500 - ERASER_WIDTHS[3] / 2);
    expect(numbers(d)).toContain(ERASER_WIDTHS[3]);
  });

  it("is empty for a stroke with no points", () => {
    expect(inkPath({ pen: "red", size: 1, points: [] })).toBe("");
  });

  it("draws two points on top of each other as a dot, not nothing", () => {
    expect(inkPath({ pen: "black", size: 2, points: [10, 10, 10, 10] }).match(/a/g)).toHaveLength(2);
  });

  it("is deterministic", () => {
    expect(inkPath(wave("blue", 3))).toBe(inkPath(wave("blue", 3)));
  });

  it("is wider for bigger sizes", () => {
    const heights = ([1, 2, 3] as const).map((size) => extent(inkPath(line("black", size, 100, 700, 6))).height);
    expect(heights[0]).toBeLessThan(heights[1]!);
    expect(heights[1]).toBeLessThan(heights[2]!);
  });

  it("never draws ink wider than its nominal width, so the moderator's constant-width picture covers it", () => {
    for (const size of [1, 2, 3] as const) {
      // A long, straight, slow stroke is as wide as ink gets.
      expect(extent(inkPath(line("black", size, 100, 700, 4))).height).toBeLessThanOrEqual(PEN_WIDTHS[size] + 0.5);
    }
  });

  it("draws the eraser at constant full width with round ends, along a straight line", () => {
    for (const size of [1, 2, 3] as const) {
      const d = inkPath(line("eraser", size, 100, 700, 100));
      expect(extent(d).height).toBeCloseTo(ERASER_WIDTHS[size], 0);
      // The ends reach half a width past the first and last points.
      expect(extent(d).width).toBeCloseTo(600 + ERASER_WIDTHS[size], 0);
    }
  });

  it("tapers ink at its ends: thinner there than in the middle", () => {
    const n = numbers(inkPath(line("black", 3, 100, 700, 8)));
    const near = (x: number): number[] => {
      const out: number[] = [];
      for (let i = 0; i + 1 < n.length; i += 2) if (Math.abs(n[i]! - x) < 6) out.push(Math.abs(n[i + 1]! - 300));
      return out;
    };
    expect(Math.max(...near(110))).toBeLessThan(Math.max(...near(400)));
  });

  it("keeps a short stroke at full width with round ends: a body, not a collapsed sliver", () => {
    for (const size of [1, 2, 3] as const) {
      for (const length of [4, 8, 12]) {
        const d = inkPath({ pen: "black", size, points: [100, 100, 100 + length, 100] });
        expect(extent(d).height).toBeCloseTo(PEN_WIDTHS[size], 0);
        expect(extent(d).width).toBeCloseTo(length + PEN_WIDTHS[size], 0);
      }
    }
  });
});

describe("outlineToPath", () => {
  it("returns an empty path for too few points to enclose anything", () => {
    expect(outlineToPath([])).toBe("");
    expect(outlineToPath([[1, 1], [2, 2]])).toBe("");
  });

  it("closes the path through the midpoints of the outline", () => {
    expect(outlineToPath([[0, 0], [10, 0], [10, 10], [0, 10]])).toBe("M5,0Q10,0 10,5 10,10 5,10 0,10 0,5 0,0 5,0 Z");
  });
});

describe("options", () => {
  it("ask for simulated pressure, mild thinning and a finished stroke for ink", () => {
    expect(INK_OPTIONS.simulatePressure).toBe(true);
    expect(INK_OPTIONS.last).toBe(true);
    expect(INK_OPTIONS.thinning).toBeGreaterThan(0);
    expect(INK_OPTIONS.thinning).toBeLessThan(0.5);
  });

  it("keep plain strokes, the eraser's and the short ones, constant: no thinning, no pressure", () => {
    expect(PLAIN_OPTIONS.thinning).toBe(0);
    expect(PLAIN_OPTIONS.simulatePressure).toBe(false);
  });
});

describe("strokeBox", () => {
  it("grows the points' bounds by the stroke's width", () => {
    expect(strokeBox({ pen: "black", size: 3, points: [100, 200, 300, 400] })).toEqual({ x: 70, y: 170, width: 260, height: 260 });
  });

  it("is kept inside the canvas", () => {
    expect(strokeBox({ pen: "eraser", size: 3, points: [0, 0, 1000, 750] })).toEqual({ x: 0, y: 0, width: 1000, height: 750 });
  });
});

function distanceToLine(px: number, py: number, line: readonly number[][]): number {
  let best = Infinity;
  for (let i = 0; i < Math.max(1, line.length - 1); i++) {
    const [ax, ay] = line[i] as number[];
    const [bx, by] = (line[i + 1] ?? line[i]) as number[];
    const dx = (bx as number) - (ax as number);
    const dy = (by as number) - (ay as number);
    const lengthSquared = dx * dx + dy * dy;
    const t = lengthSquared === 0 ? 0 : Math.min(1, Math.max(0, ((px - (ax as number)) * dx + (py - (ay as number)) * dy) / lengthSquared));
    best = Math.min(best, Math.hypot(px - ((ax as number) + t * dx), py - ((ay as number) + t * dy)));
  }
  return best;
}

describe("maskGeometry", () => {
  // Sparse and sharp: the smoothed line cuts well away from the raw one, and the outline sits on the smoothed line.
  const sparse: Stroke[] = [
    { pen: "black", size: 1, points: [100, 100, 500, 100, 500, 500, 100, 500, 100, 140] },
    { pen: "red", size: 3, points: [50, 50, 950, 700, 50, 700, 950, 50] },
    { pen: "eraser", size: 2, points: [100, 100, 900, 120, 100, 140, 900, 160, 100, 180, 900, 200] },
    { pen: "blue", size: 2, points: [0, 0, 1000, 0, 0, 750, 1000, 750, 500, 0] },
    { pen: "green", size: 1, points: [300, 300, 700, 310, 300, 320] },
  ];

  it.each(sparse.map((stroke, i) => [i, stroke] as const))("keeps every outline vertex of sparse sharp stroke %i inside the band, and the page's curves too", (_, stroke) => {
    const mask = maskGeometry(stroke);
    const shape = strokeShape(stroke);
    expect(shape?.kind).toBe("outline");
    const vertices = shape?.kind === "outline" ? shape.outline : [];
    for (const [x, y] of vertices) expect(distanceToLine(x as number, y as number, mask.points)).toBeLessThanOrEqual(mask.width / 2);
    for (const [x, y] of pagePolygon(stroke)) expect(distanceToLine(x, y, mask.points)).toBeLessThanOrEqual(mask.width / 2);
  });

  it("is needed: a band of ink width + 12 around the raw line misses part of the first stroke's outline", () => {
    const stroke = sparse[0] as Stroke;
    const raw: number[][] = [];
    for (let i = 0; i + 1 < stroke.points.length; i += 2) raw.push([stroke.points[i] as number, stroke.points[i + 1] as number]);
    const band = (strokeWidthOf(stroke.pen, stroke.size) + MASK_EXTRA_WIDTH) / 2;
    expect(Math.max(...pagePolygon(stroke).map(([x, y]) => distanceToLine(x, y, raw)))).toBeGreaterThan(band * 3);
  });

  it("is never narrower than the ink plus the usual extra", () => {
    const stroke = sparse[4] as Stroke;
    expect(maskGeometry(stroke).width).toBeGreaterThanOrEqual(strokeWidthOf(stroke.pen, stroke.size) + MASK_EXTRA_WIDTH);
  });

  it("runs the line through the smoothed points the outline is built on, not the raw ones", () => {
    const stroke = sparse[0] as Stroke;
    const mask = maskGeometry(stroke);
    expect(mask.d.startsWith("M 100 100")).toBe(true);
    expect(mask.d.match(/L/g)?.length).toBe(mask.points.length - 1);
    // The smoothed line cuts the corner at (500, 100): the raw one passes through it.
    expect(distanceToLine(500, 100, mask.points)).toBeGreaterThan(5);
  });

  it("makes a dot's mask a point as wide as the ink plus the extra", () => {
    const mask = maskGeometry({ pen: "red", size: 2, points: [400, 300] });
    expect(mask.d).toBe("M 400 300 l 0.01 0");
    expect(mask.width).toBe(PEN_WIDTHS[2] + MASK_EXTRA_WIDTH);
  });

  it("is empty for a stroke with no points", () => {
    expect(maskGeometry({ pen: "red", size: 1, points: [] }).d).toBe("");
  });
});
