import { describe, expect, it } from "vitest";
import { SquircleError, cornerParams, squirclePath, squircleRingPath } from "@/lib/squircle";

const PHONE = { width: 318, height: 668, cornerRadius: 49, cornerSmoothing: 0.6 };

/** Absolute coordinates of every M and L command, in order. */
function anchors(path: string): Array<[number, number]> {
  return [...path.matchAll(/[ML] (-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
}

describe("cornerParams", () => {
  it("makes a smoothed corner occupy (1 + smoothing) x radius of each edge", () => {
    expect(cornerParams(49, 0.6, 159).p).toBeCloseTo(78.4, 6);
  });

  it("splits that length exactly between the curves and the arc", () => {
    const { a, b, c, d, p, arc } = cornerParams(49, 0.6, 159);
    expect(a + b + c + d + arc).toBeCloseTo(p, 6);
  });

  it("is a plain quarter circle when smoothing is zero", () => {
    const { p, arc, a, b } = cornerParams(20, 0, 100);
    expect(p).toBeCloseTo(20, 6);
    expect(arc).toBeCloseTo(20, 6);
    expect(a).toBeCloseTo(0, 6);
    expect(b).toBeCloseTo(0, 6);
  });

  it("never lets a corner take more than half of the shorter side", () => {
    expect(cornerParams(49, 0.6, 30).p).toBeLessThanOrEqual(30);
    expect(cornerParams(80, 0.6, 30).radius).toBe(30);
  });
});

describe("squirclePath", () => {
  it("is one closed outline", () => {
    const path = squirclePath(PHONE);
    expect(path.startsWith("M ")).toBe(true);
    expect(path.endsWith("Z")).toBe(true);
    expect(path.match(/M /g)).toHaveLength(1);
  });

  it("touches each side of its box and stays inside it", () => {
    const points = anchors(squirclePath(PHONE));
    const xs = points.map(([x]) => x);
    const ys = points.map(([, y]) => y);
    expect(Math.min(...xs)).toBe(0);
    expect(Math.max(...xs)).toBe(318);
    expect(Math.min(...ys)).toBe(0);
    expect(Math.max(...ys)).toBe(668);
  });

  it("starts each straight edge where the corner ends", () => {
    const [[startX, startY]] = anchors(squirclePath(PHONE));
    expect(startX).toBeCloseTo(318 - 78.4, 3);
    expect(startY).toBe(0);
  });

  it("moves the whole outline by the offset", () => {
    const base = anchors(squirclePath(PHONE));
    const moved = anchors(squirclePath({ ...PHONE, offsetX: 3, offsetY: 5 }));
    moved.forEach(([x, y], i) => {
      expect(x).toBeCloseTo(base[i][0] + 3, 6);
      expect(y).toBeCloseTo(base[i][1] + 5, 6);
    });
  });

  it("draws a plain rectangle when the radius is zero", () => {
    expect(squirclePath({ width: 10, height: 20, cornerRadius: 0, cornerSmoothing: 0.6 })).toBe(
      "M 0 0 h 10 v 20 h -10 Z",
    );
  });

  it("rejects sizes and smoothing values that cannot be drawn", () => {
    expect(() => squirclePath({ ...PHONE, width: 0 })).toThrow(SquircleError);
    expect(() => squirclePath({ ...PHONE, cornerRadius: -1 })).toThrow(SquircleError);
    expect(() => squirclePath({ ...PHONE, cornerSmoothing: 1.5 })).toThrow(SquircleError);
    expect(() => squirclePath({ ...PHONE, cornerSmoothing: -0.1 })).toThrow(SquircleError);
    expect(() => squirclePath({ ...PHONE, height: 0 })).toThrow(SquircleError);
    expect(() => squirclePath({ ...PHONE, width: -5 })).toThrow(SquircleError);
    expect(() => squirclePath({ ...PHONE, width: NaN })).toThrow(SquircleError);
  });

  it("never prints NaN or Infinity for valid input, including a radius larger than the box allows", () => {
    for (const cornerRadius of [0, 1, 49, 500]) {
      for (const cornerSmoothing of [0, 0.6, 1]) {
        const path = squirclePath({ width: 40, height: 20, cornerRadius, cornerSmoothing });
        expect(path).not.toMatch(/NaN|Infinity/);
      }
    }
  });

  it("keeps every anchor inside the box for any valid radius and smoothing", () => {
    for (const cornerRadius of [0, 8, 49, 500]) {
      for (const cornerSmoothing of [0, 0.6, 1]) {
        for (const [x, y] of anchors(squirclePath({ width: 40, height: 20, cornerRadius, cornerSmoothing }))) {
          expect(x).toBeGreaterThanOrEqual(0);
          expect(x).toBeLessThanOrEqual(40);
          expect(y).toBeGreaterThanOrEqual(0);
          expect(y).toBeLessThanOrEqual(20);
        }
      }
    }
  });
});

describe("squircleRingPath", () => {
  it("holds an outer outline and an inner one inset by the ring width", () => {
    const ring = squircleRingPath(PHONE, 3);
    expect(ring.match(/M /g)).toHaveLength(2);
    const inner = anchors(ring).slice(4);
    const xs = inner.map(([x]) => x);
    const ys = inner.map(([, y]) => y);
    expect(Math.min(...xs)).toBe(3);
    expect(Math.max(...xs)).toBe(315);
    expect(Math.min(...ys)).toBe(3);
    expect(Math.max(...ys)).toBe(665);
  });

  it("applies the offset to both outlines", () => {
    const ring = anchors(squircleRingPath({ ...PHONE, offsetX: 10, offsetY: 20 }, 3));
    expect(Math.min(...ring.slice(0, 4).map(([x]) => x))).toBe(10);
    expect(Math.min(...ring.slice(4).map(([x]) => x))).toBe(13);
    expect(Math.min(...ring.slice(4).map(([, y]) => y))).toBe(23);
  });

  it("rejects a ring that leaves no room for the inner outline", () => {
    expect(() => squircleRingPath(PHONE, 0)).toThrow(SquircleError);
    expect(() => squircleRingPath(PHONE, 159)).toThrow(SquircleError);
    expect(() => squircleRingPath(PHONE, -1)).toThrow(SquircleError);
    expect(() => squircleRingPath(PHONE, NaN)).toThrow(SquircleError);
  });
});

describe("squirclePath input checks", () => {
  it("rejects a radius or smoothing that is not a finite number", () => {
    const base = { width: 318, height: 668, cornerRadius: 49, cornerSmoothing: 0.6 };
    expect(() => squirclePath({ ...base, cornerRadius: Number.NaN })).toThrow(SquircleError);
    expect(() => squirclePath({ ...base, cornerSmoothing: Number.NaN })).toThrow(SquircleError);
    expect(() => squirclePath({ ...base, cornerRadius: Number.POSITIVE_INFINITY })).toThrow(SquircleError);
    expect(() => squirclePath({ ...base, width: Number.POSITIVE_INFINITY })).toThrow(SquircleError);
  });
});
