import { describe, expect, it } from "vitest";
import type { PenId, Stroke, StrokeSize } from "@/types/guestbook";
import { pageInkMap } from "./__fixtures__/pagePaint";
import { INKS } from "./guestbookPens";
import { RASTER_HEIGHT, RASTER_WIDTH, rasterizeStages, showsInk } from "./guestbookRaster";

/**
 * The moderator must see what the page shows. The page is rebuilt apart from the rasteriser (see
 * `pagePaint`): the path text the page is given, filled exactly at pixel centres. Every pixel that shows ink
 * there must be ink in the moderator's last picture. No tolerance: the rasteriser's own margin (ink grown,
 * eraser shrunk by a pixel) is what makes this hold.
 */

const PAPER = [0xff, 0xff, 0xff];

function isInk(pixels: Uint8Array, index: number): boolean {
  return pixels[index * 3] !== PAPER[0] || pixels[index * 3 + 1] !== PAPER[1] || pixels[index * 3 + 2] !== PAPER[2];
}

/** How many pixels show ink on the page but not in the moderator's last stage. */
function missing(strokes: readonly Stroke[]): { missed: number; shown: number } {
  const page = pageInkMap(strokes);
  const last = rasterizeStages(strokes).at(-1) as Uint8Array;
  let missed = 0;
  let shown = 0;
  for (let i = 0; i < page.length; i++) {
    if ((page[i] as number) < 0) continue;
    shown++;
    if (!isInk(last, i)) missed++;
  }
  return { missed, shown };
}

/** A small seeded generator (mulberry32), so a failing set can be reproduced from its number. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PENS: PenId[] = [...INKS.map((ink) => ink.id), "eraser"];

function randomStroke(next: () => number): Stroke {
  const eraser = next() < 0.4;
  const pen = eraser ? "eraser" : PENS[Math.floor(next() * INKS.length)] as PenId;
  const size = (1 + Math.floor(next() * 3)) as StrokeSize;
  const kind = next();
  const count = kind < 0.08 ? 1 : kind < 0.55 ? 2 + Math.floor(next() * 9) : 20 + Math.floor(next() * 60);
  const sparse = kind < 0.55;
  const clamp = (value: number, max: number): number => Math.round(Math.min(max, Math.max(0, value)));
  let x = next() * 1000;
  let y = next() * 750;
  let heading = next() * Math.PI * 2;
  const points: number[] = [];
  for (let i = 0; i < count; i++) {
    points.push(clamp(x, 1000), clamp(y, 750));
    if (sparse) {
      x = next() * 1000;
      y = next() * 750;
    } else {
      heading += (next() - 0.5) * 1.2;
      const step = 4 + next() * 20;
      x += Math.cos(heading) * step;
      y += Math.sin(heading) * step;
    }
  }
  return { pen, size, points };
}

describe("the moderator's picture against the page", () => {
  it("keeps every ink pixel the page shows, over a few hundred seeded drawings", () => {
    let shownTotal = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const next = seeded(seed);
      const strokes = Array.from({ length: 1 + Math.floor(next() * 5) }, () => randomStroke(next));
      const { missed, shown } = missing(strokes);
      shownTotal += shown;
      expect(missed, `seed ${seed}`).toBe(0);
    }
    // The comparison is not vacuous: the drawings do show a lot of ink.
    expect(shownTotal).toBeGreaterThan(100_000);
  }, 120_000);

  /** The evasion: harmless ink first (so what follows falls after the last stage cut), then sparse sharp ink, then an eraser along it. */
  function attack(eraserSize: StrokeSize): Stroke[] {
    const harmless: Stroke = { pen: "grey", size: 1, points: Array.from({ length: 200 }, (_, i) => (i % 2 === 0 ? 800 + (i % 7) * 4 : 700)) };
    const hidden: Stroke = { pen: "black", size: 1, points: [100, 100, 500, 100, 500, 500, 100, 500, 100, 140] };
    const eraser: number[] = [];
    const corners = [[100, 100], [500, 100], [500, 500], [100, 500], [100, 140]] as const;
    for (let c = 0; c + 1 < corners.length; c++) {
      const [x0, y0] = corners[c] as readonly [number, number];
      const [x1, y1] = corners[c + 1] as readonly [number, number];
      const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 4);
      for (let s = 0; s < steps; s++) eraser.push(Math.round(x0 + ((x1 - x0) * s) / steps), Math.round(y0 + ((y1 - y0) * s) / steps));
    }
    eraser.push(100, 140);
    return [harmless, hidden, { pen: "eraser", size: eraserSize, points: eraser }];
  }

  it.each([1, 2, 3] as const)("shows the moderator the sparse sharp ink an eraser (size %i) only seems to wipe", (size) => {
    const strokes = attack(size);
    const { missed, shown } = missing(strokes);
    expect(shown).toBeGreaterThan(300); // the page really does keep much of the black ink
    expect(missed).toBe(0);
    const last = rasterizeStages(strokes).at(-1) as Uint8Array;
    let black = 0;
    for (let i = 0; i < RASTER_WIDTH * RASTER_HEIGHT; i++) if (last[i * 3] === 0x18 && last[i * 3 + 1] === 0x18 && last[i * 3 + 2] === 0x1b) black++;
    expect(black).toBeGreaterThan(300);
  });

  it("agrees with the page on the cut-off cases: one point, a still stroke, a short stroke", () => {
    const strokes: Stroke[] = [
      { pen: "red", size: 3, points: [300, 300] },
      { pen: "blue", size: 2, points: [600, 300, 600, 300, 600, 300] },
      { pen: "green", size: 3, points: [100, 600, 110, 604, 120, 600] },
      { pen: "eraser", size: 1, points: [300, 300] },
    ];
    expect(missing(strokes).missed).toBe(0);
  });
});

describe("showsInk", () => {
  it("is true for ink and false once an eraser has clearly covered all of it", () => {
    const ink: Stroke = { pen: "black", size: 1, points: [300, 300, 400, 300] };
    expect(showsInk([ink])).toBe(true);
    expect(showsInk([ink, { pen: "eraser", size: 3, points: [250, 300, 300, 300, 400, 300, 450, 300] }])).toBe(false);
  });

  it("is false for nothing and for an eraser alone", () => {
    expect(showsInk([])).toBe(false);
    expect(showsInk([{ pen: "eraser", size: 3, points: [100, 100, 200, 200] }])).toBe(false);
  });
});
