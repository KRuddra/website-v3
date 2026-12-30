import { crc32, inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import type { Stroke } from "@/types/guestbook";
import { validateDraft } from "./guestbook";
import { MAX_POINTS_PER_DRAWING, MAX_POINTS_PER_STROKE } from "./guestbookLimits";
import { INKS } from "./guestbookPens";
import { RASTER_HEIGHT, RASTER_WIDTH, rasterizeStages, rasterizeStrokes, stageStrokeCounts, strokesToPng, strokesToStagePngs } from "./guestbookRaster";

function chunks(png: Uint8Array): Array<{ type: string; data: Buffer }> {
  const buf = Buffer.from(png);
  const out: Array<{ type: string; data: Buffer }> = [];
  for (let at = 8; at < buf.length; ) {
    const length = buf.readUInt32BE(at);
    out.push({ type: buf.toString("ascii", at + 4, at + 8), data: buf.subarray(at + 8, at + 8 + length) });
    at += 12 + length;
  }
  return out;
}

/** Decodes the PNG back to a function from raster pixel to hex colour. */
function decode(png: Uint8Array): (x: number, y: number) => string {
  const idat = chunks(png).find((c) => c.type === "IDAT")!.data;
  const raw = inflateSync(idat);
  const stride = RASTER_WIDTH * 3 + 1;
  return (x, y) => {
    const at = y * stride + 1 + x * 3;
    return [raw[at]!, raw[at + 1]!, raw[at + 2]!].map((v) => v.toString(16).padStart(2, "0")).join("");
  };
}

const strokes: Stroke[] = [
  { pen: "black", size: 1, points: [100, 100, 300, 100] },
  { pen: "blue", size: 1, points: [200, 400] },
  { pen: "red", size: 1, points: [600, 600, 700, 600] },
];

describe("strokesToPng", () => {
  it("writes the PNG signature and an RGB IHDR", () => {
    const png = strokesToPng(strokes);
    expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const ihdr = chunks(png)[0]!;
    expect(ihdr.type).toBe("IHDR");
    expect(ihdr.data.readUInt32BE(0)).toBe(500);
    expect(ihdr.data.readUInt32BE(4)).toBe(375);
    expect([...ihdr.data.subarray(8)]).toEqual([8, 2, 0, 0, 0]);
    expect(chunks(png).map((c) => c.type)).toEqual(["IHDR", "IDAT", "IEND"]);
  });

  it("inflates to the right size with filter byte 0 on every row", () => {
    const raw = inflateSync(chunks(strokesToPng(strokes)).find((c) => c.type === "IDAT")!.data);
    expect(raw.length).toBe(RASTER_HEIGHT * (RASTER_WIDTH * 3 + 1));
    for (let y = 0; y < RASTER_HEIGHT; y++) expect(raw[y * (RASTER_WIDTH * 3 + 1)]).toBe(0);
  });

  it("paints pen colours at known points and white elsewhere", () => {
    const at = decode(strokesToPng(strokes));
    expect(at(50, 50)).toBe("18181b"); // start of the black segment (canvas 100,100)
    expect(at(100, 50)).toBe("18181b"); // middle of it
    expect(at(100, 51)).toBe("18181b"); // inside the half width (1.5px)
    expect(at(100, 53)).toBe("ffffff"); // outside it
    expect(at(100, 200)).toBe("1d4ed8"); // the single-point blue stroke, canvas (200, 400)
    expect(at(103, 200)).toBe("ffffff"); // it is one disc only
    expect(at(325, 300)).toBe("dc2626"); // the red segment, canvas (600..700, 600)
    expect(at(360, 300)).toBe("ffffff");
  });

  it("is deterministic", () => {
    expect(Buffer.from(strokesToPng(strokes)).equals(Buffer.from(strokesToPng(strokes)))).toBe(true);
  });

  it("is all white for no strokes", () => {
    const at = decode(strokesToPng([]));
    expect(at(0, 0)).toBe("ffffff");
    expect(at(499, 374)).toBe("ffffff");
  });

  it("has a valid CRC on every chunk", () => {
    const buf = Buffer.from(strokesToPng(strokes));
    for (let at = 8; at < buf.length; ) {
      const length = buf.readUInt32BE(at);
      expect(buf.readUInt32BE(at + 8 + length)).toBe(crc32(buf.subarray(at + 4, at + 8 + length)));
      at += 12 + length;
    }
  });
});

/** The raw pixel at (x, y) as hex. */
function pixelAt(pixels: Uint8Array, x: number, y: number): string {
  const at = (y * RASTER_WIDTH + x) * 3;
  return [pixels[at]!, pixels[at + 1]!, pixels[at + 2]!].map((v) => v.toString(16).padStart(2, "0")).join("");
}

/** How many pixels of column x are not white. */
function inkInColumn(pixels: Uint8Array, x: number): number {
  let count = 0;
  for (let y = 0; y < RASTER_HEIGHT; y++) if (pixelAt(pixels, x, y) !== "ffffff") count++;
  return count;
}

function inkInRow(pixels: Uint8Array, y: number): number {
  let count = 0;
  for (let x = 0; x < RASTER_WIDTH; x++) if (pixelAt(pixels, x, y) !== "ffffff") count++;
  return count;
}

describe("stroke size and pen in the raster", () => {
  const line = (size: 1 | 2 | 3): Stroke => ({ pen: "black", size, points: [200, 400, 800, 400] });

  it("paints wider lines for bigger sizes, at the full width of the size (6, 16 and 30 canvas units, half that in pixels)", () => {
    const widths = ([1, 2, 3] as const).map((size) => inkInColumn(rasterizeStrokes([line(size)]), 250));
    [3, 8, 15].forEach((expected, i) => expect(Math.abs((widths[i] as number) - expected)).toBeLessThanOrEqual(1));
    expect(widths[0]).toBeLessThan(widths[1]!);
    expect(widths[1]).toBeLessThan(widths[2]!);
  });

  it("gives a line round ends that reach half its width past the end points", () => {
    const pixels = rasterizeStrokes([line(3)]); // radius 7.5px, from raster x 100 to 400
    expect(pixelAt(pixels, 95, 200)).toBe("18181b");
    expect(pixelAt(pixels, 91, 200)).toBe("ffffff");
    expect(pixelAt(pixels, 100, 193)).toBe("18181b");
    // The corner of a square end would be painted; a round one leaves it white.
    expect(pixelAt(pixels, 94, 194)).toBe("ffffff");
  });

  it("keeps a slanted line the same width all along", () => {
    const pixels = rasterizeStrokes([{ pen: "black", size: 3, points: [100, 100, 900, 700] }]);
    const rows = [100, 150, 200, 250].map((y) => inkInRow(pixels, y));
    // A 15px line at slope 0.75 is 15 / sin(angle) = 25px wide along a row.
    for (const width of rows) expect(Math.abs(width - 25)).toBeLessThanOrEqual(1);
  });

  it("clips a line that leaves the raster without painting outside it", () => {
    const pixels = rasterizeStrokes([{ pen: "red", size: 3, points: [0, 0, 1000, 750] }]);
    expect(pixels.length).toBe(RASTER_WIDTH * RASTER_HEIGHT * 3);
    expect(pixelAt(pixels, 0, 0)).toBe("dc2626");
    expect(pixelAt(pixels, RASTER_WIDTH - 1, RASTER_HEIGHT - 1)).toBe("dc2626");
  });

  it.each(INKS.map((ink) => [ink.id, ink.color.slice(1)] as const))("paints the %s ink as %s", (pen, hex) => {
    const pixels = rasterizeStrokes([{ pen, size: 2, points: [500, 375, 600, 375] }]);
    expect(pixelAt(pixels, 275, 187)).toBe(hex);
  });

  it("paints the eraser white over ink, and leaves the ink outside the eraser's path", () => {
    const pixels = rasterizeStrokes([
      { pen: "black", size: 3, points: [200, 400, 800, 400] },
      { pen: "eraser", size: 2, points: [500, 300, 500, 500] }, // 12px wide, raster x 244 to 256
    ]);
    expect(pixelAt(pixels, 230, 200)).toBe("18181b");
    expect(pixelAt(pixels, 250, 200)).toBe("ffffff");
    expect(pixelAt(pixels, 270, 200)).toBe("18181b");
  });

  it("makes the eraser wider than the pen of the same size, less a pixel of margin each side", () => {
    const penWidth = inkInColumn(rasterizeStrokes([{ pen: "black", size: 2, points: [200, 400, 800, 400] }]), 250);
    const whole = inkInColumn(rasterizeStrokes([line3()]), 250);
    const left = inkInColumn(rasterizeStrokes([line3(), { pen: "eraser", size: 2, points: [200, 400, 800, 400] }]), 250);
    // The size 2 eraser is 12px, shrunk by a pixel each side to 10; the size 3 ink is 15px, grown by a pixel each side to 17.
    expect(penWidth).toBeGreaterThanOrEqual(7);
    expect(left).toBeGreaterThanOrEqual(5);
    expect(left).toBeLessThanOrEqual(8);
    // What it wipes is more than the same-size pen would draw.
    expect(whole - left).toBeGreaterThan(penWidth);
  });
});

function line3(): Stroke {
  return { pen: "black", size: 3, points: [200, 400, 800, 400] };
}

describe("stages and the eraser", () => {
  const drawn: Stroke = { pen: "red", size: 3, points: [200, 200, 400, 200, 600, 200] };
  const wipe: Stroke = { pen: "eraser", size: 3, points: [100, 200, 300, 200, 500, 200, 700, 200] };
  const after: Stroke = { pen: "blue", size: 1, points: [100, 600, 900, 600] };

  it("shows ink in an earlier stage that a later eraser stroke wipes from the finished picture", () => {
    const stages = rasterizeStages([drawn, wipe, after]);
    const last = stages.at(-1)!;
    expect(stages.length).toBeGreaterThan(1);
    expect(pixelAt(last, 150, 100)).toBe("ffffff");
    expect(pixelAt(stages[0]!, 150, 100)).toBe("dc2626");
  });

  it("cannot be made to skip the ink by piling eraser points on: eraser strokes weigh nothing in the stage cuts", () => {
    const heavyWipe: Stroke = { pen: "eraser", size: 3, points: Array.from({ length: 1000 }, (_, i) => (i % 2 === 0 ? 100 + (i % 600) : 200)) };
    const stages = rasterizeStages([drawn, heavyWipe]);
    expect(stages).toHaveLength(2);
    expect(pixelAt(stages[0]!, 150, 100)).toBe("dc2626");
    expect(pixelAt(stages[1]!, 150, 100)).toBe("ffffff");
  });

  it("draws the last stage as the visitor sees it: the eraser only wipes ink drawn before it", () => {
    const [last] = rasterizeStages([drawn, wipe, after]).slice(-1);
    expect(pixelAt(last!, 150, 300)).toBe("1d4ed8");
  });

  it("still ends with the whole drawing in the PNG stages", () => {
    const pngs = strokesToStagePngs([drawn, wipe, after]);
    expect(Buffer.from(pngs.at(-1)!).equals(Buffer.from(strokesToPng([drawn, wipe, after])))).toBe(true);
    expect(pngs.length).toBeGreaterThan(1);
  });
});

const stroke = (points: number): Stroke => ({ pen: "black", size: 1, points: Array.from({ length: points * 2 }, (_, i) => i) });

describe("stageStrokeCounts", () => {
  it("is empty for no strokes and one stage for one stroke", () => {
    expect(stageStrokeCounts([])).toEqual([]);
    expect(stageStrokeCounts([stroke(500)])).toEqual([1]);
  });

  it("gives up to four cumulative stages at about 25, 50, 75 and 100 percent, on stroke boundaries", () => {
    expect(stageStrokeCounts(Array.from({ length: 8 }, () => stroke(10)))).toEqual([2, 4, 6, 8]);
    expect(stageStrokeCounts(Array.from({ length: 100 }, () => stroke(10)))).toEqual([25, 50, 75, 100]);
  });

  it("gives fewer stages for fewer strokes, never repeating one, and always ends with every stroke", () => {
    expect(stageStrokeCounts([stroke(10), stroke(10)])).toEqual([1, 2]);
    expect(stageStrokeCounts([stroke(10), stroke(10), stroke(10)])).toEqual([1, 2, 3]);
    // One huge first stroke crosses the first three targets at once.
    expect(stageStrokeCounts([stroke(1000), stroke(5), stroke(5), stroke(5)])).toEqual([1, 4]);
  });
});

describe("strokesToStagePngs", () => {
  it("returns one growing picture per stage, the last equal to the whole drawing", () => {
    const stages = strokesToStagePngs(strokes);
    expect(stages).toHaveLength(3);
    expect(Buffer.from(stages.at(-1)!).equals(Buffer.from(strokesToPng(strokes)))).toBe(true);
    expect(Buffer.from(stages[0]!).equals(Buffer.from(strokesToPng(strokes.slice(0, 1))))).toBe(true);
  });

  it("never returns two identical pictures", () => {
    const same: Stroke[] = [{ pen: "black", size: 1, points: [100, 100, 300, 100] }, { pen: "black", size: 1, points: [100, 100, 300, 100] }];
    expect(strokesToStagePngs(same)).toHaveLength(1);
  });
});

/** A stroke of `count` points zigzagging corner to corner, the worst case for filling; thick, the widest lines. */
function zigzag(pen: Stroke["pen"], count: number, size: Stroke["size"] = 3): Stroke {
  const points: number[] = [];
  for (let i = 0; i < count; i++) points.push(i % 2 === 0 ? 0 : 1000, i % 2 === 0 ? 0 : 750);
  return { pen, size, points };
}

/** The largest drawings the rules allow (3000 points): ink then a size 3 eraser over it, and 200 strokes alternating the two. */
function maximumDrawings(): Record<string, Stroke[]> {
  return {
    "two full strokes, ink then eraser": [zigzag("black", MAX_POINTS_PER_STROKE), zigzag("eraser", MAX_POINTS_PER_STROKE)],
    "two full strokes, eraser then ink": [zigzag("eraser", MAX_POINTS_PER_STROKE), zigzag("black", MAX_POINTS_PER_STROKE)],
    "200 strokes, alternating ink and eraser": Array.from({ length: 200 }, (_, i) => zigzag(i % 2 === 0 ? "red" : "eraser", MAX_POINTS_PER_DRAWING / 200)),
  };
}

/** Wall-clock of the best of `runs`, so a busy machine (another test file, a build) cannot fail it with one slow run. */
function bestOf(runs: number, work: () => void): number {
  let best = Infinity;
  for (let i = 0; i < runs; i++) {
    const start = performance.now();
    work();
    best = Math.min(best, performance.now() - start);
  }
  return best;
}

describe("rasteriser speed", () => {
  // The moderation call may take 20 s of the request, so the scan must stay a small part of it: well under half a second.
  it.each(Object.entries(maximumDrawings()))("rasterises a maximum legal drawing (%s) in well under 500 ms", (_name, drawing) => {
    expect(drawing.reduce((sum, s) => sum + s.points.length / 2, 0)).toBe(MAX_POINTS_PER_DRAWING);
    validateDraft({ name: "A", note: "", strokes: drawing });
    rasterizeStages(drawing); // warm up, so the bound measures the work and not the JIT
    const best = bestOf(3, () => rasterizeStages(drawing));
    expect(best).toBeLessThan(400);
  });
});
