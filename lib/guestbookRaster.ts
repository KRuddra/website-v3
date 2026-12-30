import { crc32, deflateSync } from "node:zlib";
import type { PenId, Stroke } from "@/types/guestbook";
import { CANVAS_WIDTH } from "./guestbookLimits";
import { flattenShape, strokeShape } from "./guestbookInk";
import { INKS, PAPER_COLOR, strokeWidthOf } from "./guestbookPens";

/** The picture sent to the moderator: half the canvas, which keeps the PNG small and the strokes legible. */
export const RASTER_WIDTH = 500;
export const RASTER_HEIGHT = 375;

const SCALE = RASTER_WIDTH / CANVAS_WIDTH;
const CHANNELS = 3;

type Rgb = readonly [number, number, number];

function hexToRgb(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
}

/**
 * The picture is kept as palette indices, one byte per pixel, and turned into RGB once per image.
 * Index 0 is the paper, which the eraser paints too. A line's row of pixels is then one native
 * `fill`, which is what keeps thick lines cheap.
 */
const PALETTE: readonly Rgb[] = [hexToRgb(PAPER_COLOR), ...INKS.map((ink) => hexToRgb(ink.color))];
const PAPER_INDEX = 0;

function paletteIndex(pen: PenId): number {
  const at = INKS.findIndex((ink) => ink.id === pen);
  return at < 0 ? PAPER_INDEX : at + 1;
}

const PNG_SIGNATURE = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function createCanvas(): Uint8Array {
  return new Uint8Array(RASTER_WIDTH * RASTER_HEIGHT).fill(PAPER_INDEX);
}

/** Raw RGB pixels, row by row, 3 bytes each. */
function toRgb(indices: Uint8Array): Uint8Array {
  const rgb = new Uint8Array(indices.length * CHANNELS);
  for (let i = 0; i < indices.length; i++) {
    const colour = PALETTE[indices[i] as number] as Rgb;
    const at = i * CHANNELS;
    rgb[at] = colour[0];
    rgb[at + 1] = colour[1];
    rgb[at + 2] = colour[2];
  }
  return rgb;
}

interface Capsule {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  r: number;
  /** The four corners of the rectangle along the segment, as [x, y] pairs, in order round it. */
  corners: readonly number[];
}

function capsule(x0: number, y0: number, x1: number, y1: number, r: number): Capsule {
  const length = Math.hypot(x1 - x0, y1 - y0);
  if (length === 0) return { x0, y0, x1, y1, r, corners: [] };
  const nx = (-(y1 - y0) / length) * r;
  const ny = ((x1 - x0) / length) * r;
  return { x0, y0, x1, y1, r, corners: [x0 + nx, y0 + ny, x1 + nx, y1 + ny, x1 - nx, y1 - ny, x0 - nx, y0 - ny] };
}

/** Widens `span` ([left, right]) to the x range a disc covers on the line y; the span is left alone when the line misses the disc. */
function discSpan(cx: number, cy: number, r: number, y: number, span: number[]): void {
  const dy = y - cy;
  if (dy < -r || dy > r) return;
  const half = Math.sqrt(r * r - dy * dy);
  span[0] = Math.min(span[0] as number, cx - half);
  span[1] = Math.max(span[1] as number, cx + half);
}

function edgeSpan(c: readonly number[], from: number, to: number, y: number, span: number[]): void {
  const ay = c[from * 2 + 1] as number;
  const by = c[to * 2 + 1] as number;
  if (ay === by || (y < ay && y < by) || (y > ay && y > by)) return;
  const ax = c[from * 2] as number;
  const bx = c[to * 2] as number;
  const x = ax + ((y - ay) * (bx - ax)) / (by - ay);
  span[0] = Math.min(span[0] as number, x);
  span[1] = Math.max(span[1] as number, x);
}

/**
 * The x range the capsule covers on the line y: the union of its two end discs and its rectangle is one
 * unbroken interval, so its ends are the extremes of the pieces. `span` is [left, right]; left > right means none.
 */
function capsuleSpan(c: Capsule, y: number, span: number[]): void {
  span[0] = Number.POSITIVE_INFINITY;
  span[1] = Number.NEGATIVE_INFINITY;
  discSpan(c.x0, c.y0, c.r, y, span);
  if (c.corners.length === 0) return;
  discSpan(c.x1, c.y1, c.r, y, span);
  for (let edge = 0; edge < 4; edge++) edgeSpan(c.corners, edge, (edge + 1) % 4, y, span);
}

/** Fills every pixel whose centre lies within the capsule: a line of constant width with round ends. */
function fillCapsule(indices: Uint8Array, c: Capsule, index: number): void {
  const top = Math.max(0, Math.ceil(Math.min(c.y0, c.y1) - c.r - 0.5));
  const bottom = Math.min(RASTER_HEIGHT - 1, Math.floor(Math.max(c.y0, c.y1) + c.r - 0.5));
  const span = [0, 0];
  for (let row = top; row <= bottom; row++) {
    capsuleSpan(c, row + 0.5, span);
    const left = Math.max(0, Math.ceil((span[0] as number) - 0.5));
    const right = Math.min(RASTER_WIDTH - 1, Math.floor((span[1] as number) - 0.5));
    if (left <= right) indices.fill(index, row * RASTER_WIDTH + left, row * RASTER_WIDTH + right + 1);
  }
}

/**
 * How far the picture is pushed in the scan's favour, in raster pixels. Ink is grown by this much and the
 * eraser shrunk by it, so rounding (a pixel is whole, the page's edge is not) and the straight pieces that
 * stand in for the page's curves can only ever leave more ink in the scan than on the page, never less.
 */
const MARGIN_PX = 1;

/** Crossings are kept as integers, this many to the pixel, so a row's crossings sort as plain numbers. */
const CROSSING_STEPS = 256;

type Span = (row: number, left: number, right: number) => void;

/** The rows of the raster whose centre line y + 0.5 an edge crosses: from ceil(top - 0.5) up to, not including, ceil(bottom - 0.5). */
function crossedRows(y0: number, y1: number): [number, number] {
  const first = Math.max(0, Math.ceil(Math.min(y0, y1) - 0.5));
  const last = Math.min(RASTER_HEIGHT - 1, Math.ceil(Math.max(y0, y1) - 0.5) - 1);
  return [first, last];
}

/**
 * Calls `span` for each run of pixels whose centres lie inside the polygon (x, y interleaved, in raster
 * pixels) by the non-zero winding rule, the SVG default `fill-rule` the page's paths use. Edges are bucketed
 * by row once, so the work is the polygon's crossings and not rows times edges.
 */
function fillPolygon(polygon: readonly number[], span: Span): void {
  const count = polygon.length / 2;
  const starts = new Int32Array(RASTER_HEIGHT + 1);
  for (let i = 0; i < count; i++) {
    const next = (i + 1) % count;
    const [first, last] = crossedRows(polygon[i * 2 + 1] as number, polygon[next * 2 + 1] as number);
    for (let row = first; row <= last; row++) starts[row + 1]++;
  }
  for (let row = 0; row < RASTER_HEIGHT; row++) starts[row + 1] = (starts[row + 1] as number) + (starts[row] as number);
  const crossings = new Int32Array(starts[RASTER_HEIGHT] as number);
  const filled = starts.slice(0, RASTER_HEIGHT);
  for (let i = 0; i < count; i++) {
    const next = (i + 1) % count;
    const x0 = polygon[i * 2] as number;
    const y0 = polygon[i * 2 + 1] as number;
    const x1 = polygon[next * 2] as number;
    const y1 = polygon[next * 2 + 1] as number;
    const [first, last] = crossedRows(y0, y1);
    const upward = y1 > y0 ? 1 : 0;
    for (let row = first; row <= last; row++) {
      const x = x0 + ((row + 0.5 - y0) * (x1 - x0)) / (y1 - y0);
      const at = filled[row] as number;
      crossings[at] = Math.round(x * CROSSING_STEPS) * 2 + upward;
      filled[row] = at + 1;
    }
  }
  for (let row = 0; row < RASTER_HEIGHT; row++) {
    const line = crossings.subarray(starts[row] as number, starts[row + 1] as number);
    line.sort();
    let winding = 0;
    let from = 0;
    for (const packed of line) {
      const q = Math.floor(packed / 2);
      const wasOutside = winding === 0;
      winding += packed - q * 2 === 1 ? 1 : -1;
      if (wasOutside) from = q;
      else if (winding === 0) {
        const left = Math.max(0, Math.ceil(from / CROSSING_STEPS - 0.5));
        const right = Math.min(RASTER_WIDTH - 1, Math.floor(q / CROSSING_STEPS - 0.5));
        if (left <= right) span(row, left, right);
      }
    }
  }
}

/** The shape's polygon in raster pixels; null when the page draws nothing. */
function rasterPolygon(stroke: Stroke): number[] | null {
  const shape = strokeShape(stroke);
  if (!shape) return null;
  return flattenShape(shape).map((value) => value * SCALE);
}

/** Every edge of the polygon, as a line `MARGIN_PX` pixels to each side of it, painted with `index`. */
function paintEdges(indices: Uint8Array, polygon: readonly number[], index: number): void {
  const count = polygon.length / 2;
  for (let i = 0; i < count; i++) {
    const next = (i + 1) % count;
    const edge = capsule(polygon[i * 2] as number, polygon[i * 2 + 1] as number, polygon[next * 2] as number, polygon[next * 2 + 1] as number, MARGIN_PX);
    fillCapsule(indices, edge, index);
  }
}

/**
 * Ink: the page's outline filled, plus a pixel's margin around its edge, plus the raw line at the stroke's
 * full width (round-ended, so a stroke's ends and a tap show whatever the taper does). The scan sees at least
 * everything the page shows, wherever the library moves the outline to.
 */
function drawInk(indices: Uint8Array, stroke: Stroke): void {
  const index = paletteIndex(stroke.pen);
  const polygon = rasterPolygon(stroke);
  if (polygon) {
    fillPolygon(polygon, (row, left, right) => indices.fill(index, row * RASTER_WIDTH + left, row * RASTER_WIDTH + right + 1));
    paintEdges(indices, polygon, index);
  }
  drawRawLine(indices, stroke, index);
}

/** The raw points joined by lines at the stroke's full width: the most a stroke can show along its own points. */
function drawRawLine(indices: Uint8Array, stroke: Stroke, index: number): void {
  const r = (strokeWidthOf(stroke.pen, stroke.size) * SCALE) / 2;
  const { points } = stroke;
  const x = (i: number): number => (points[i] ?? 0) * SCALE;
  fillCapsule(indices, capsule(x(0), x(1), x(0), x(1), r), index);
  for (let i = 2; i + 1 < points.length; i += 2) {
    fillCapsule(indices, capsule(x(i - 2), x(i - 1), x(i), x(i + 1), r), index);
  }
}

/** True when the pixel at `at` and all eight around it are inside; pixels on the raster's edge never are. */
function surrounded(inside: Uint8Array, at: number): boolean {
  const up = at - RASTER_WIDTH;
  const down = at + RASTER_WIDTH;
  return (
    inside[at - 1] === 1 && inside[at] === 1 && inside[at + 1] === 1 &&
    inside[up - 1] === 1 && inside[up] === 1 && inside[up + 1] === 1 &&
    inside[down - 1] === 1 && inside[down] === 1 && inside[down + 1] === 1
  );
}

/**
 * The eraser: the page's own eraser outline filled, then shrunk by a pixel (a pixel is wiped only when it and
 * its eight neighbours are inside), so the scan never wipes ink the page's eraser leaves. Shrinking the filled
 * picture, not the path, keeps the page's outline (the library picks points by size, so a smaller eraser is a
 * different path) and does not carve lines where an overlapping outline crosses itself.
 */
function drawEraser(indices: Uint8Array, stroke: Stroke): void {
  const polygon = rasterPolygon(stroke);
  if (!polygon) return;
  const inside = new Uint8Array(RASTER_WIDTH * RASTER_HEIGHT);
  const rowLeft = new Int32Array(RASTER_HEIGHT).fill(RASTER_WIDTH);
  const rowRight = new Int32Array(RASTER_HEIGHT).fill(-1);
  fillPolygon(polygon, (row, left, right) => {
    inside.fill(1, row * RASTER_WIDTH + left, row * RASTER_WIDTH + right + 1);
    rowLeft[row] = Math.min(rowLeft[row] as number, left);
    rowRight[row] = Math.max(rowRight[row] as number, right);
  });
  for (let row = 1; row < RASTER_HEIGHT - 1; row++) {
    const from = Math.max(1, rowLeft[row] as number);
    const to = Math.min(RASTER_WIDTH - 2, rowRight[row] as number);
    for (let x = from; x <= to; x++) {
      const at = row * RASTER_WIDTH + x;
      if (surrounded(inside, at)) indices[at] = PAPER_INDEX;
    }
  }
}

function drawStroke(indices: Uint8Array, stroke: Stroke): void {
  if (stroke.pen === "eraser") drawEraser(indices, stroke);
  else drawInk(indices, stroke);
}

function paintedStrokes(strokes: readonly Stroke[]): Uint8Array {
  const indices = createCanvas();
  for (const stroke of strokes) drawStroke(indices, stroke);
  return indices;
}

/** True when the finished drawing, erasers and all, still has ink in it. Expects strokes that passed `validateDraft`. */
export function showsInk(strokes: readonly Stroke[]): boolean {
  return paintedStrokes(strokes).some((index) => index !== PAPER_INDEX);
}

/** The strokes on a white background, as raw RGB. Expects strokes that passed `validateDraft`. */
export function rasterizeStrokes(strokes: readonly Stroke[]): Uint8Array {
  return toRgb(paintedStrokes(strokes));
}

export const MAX_STAGES = 4;

/** Eraser strokes weigh nothing: wiping must not be able to push the ink it wipes past a stage's cut. */
function pointCount(stroke: Stroke): number {
  return stroke.pen === "eraser" ? 0 : stroke.points.length / 2;
}

/**
 * How many strokes each stage holds, cumulatively, ascending, ending with all of them. Stage k of 4 ends at
 * the first stroke boundary at or after k/4 of the ink points, so a stage never cuts a stroke in half. Stages
 * that would hold the same strokes are listed once, which gives fewer stages for fewer strokes.
 */
export function stageStrokeCounts(strokes: readonly Stroke[]): number[] {
  if (strokes.length === 0) return [];
  const total = strokes.reduce((sum, stroke) => sum + pointCount(stroke), 0);
  const counts = new Set<number>();
  let seen = 0;
  let stage = 1;
  strokes.forEach((stroke, index) => {
    seen += pointCount(stroke);
    // A long stroke can cross several targets at once: one stage ends there.
    if (seen * MAX_STAGES >= stage * total) {
      counts.add(index + 1);
      while (stage <= MAX_STAGES && seen * MAX_STAGES >= stage * total) stage++;
    }
  });
  counts.add(strokes.length);
  return [...counts];
}

/**
 * Raw pixels after each stage, the last being the drawing as the visitor sees it. The earlier stages leave
 * the eraser out, so ink that is wiped later still shows in the stage that was drawn before it (the
 * moderator is asked to refuse what any stage shows). They are drawn incrementally on one canvas; the
 * last is a second pass. Each entry is its own copy.
 */
export function rasterizeStages(strokes: readonly Stroke[]): Uint8Array[] {
  const counts = stageStrokeCounts(strokes);
  const inkOnly = createCanvas();
  const stages: Uint8Array[] = [];
  let drawn = 0;
  for (const count of counts.slice(0, -1)) {
    for (; drawn < count; drawn++) {
      const stroke = strokes[drawn] as Stroke;
      if (stroke.pen !== "eraser") drawInk(inkOnly, stroke);
    }
    stages.push(toRgb(inkOnly));
  }
  if (counts.length > 0) stages.push(rasterizeStrokes(strokes));
  return stages;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  out.set(data, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

function header(): Uint8Array {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(RASTER_WIDTH, 0);
  ihdr.writeUInt32BE(RASTER_HEIGHT, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: RGB
  // compression, filter method and interlace stay 0
  return ihdr;
}

/** Each scanline gets a leading filter byte of 0 (no filter). */
function withFilterBytes(pixels: Uint8Array): Uint8Array {
  const stride = RASTER_WIDTH * CHANNELS;
  const raw = new Uint8Array(RASTER_HEIGHT * (stride + 1));
  for (let y = 0; y < RASTER_HEIGHT; y++) {
    raw.set(pixels.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  return raw;
}

/** An 8-bit RGB PNG of the raw pixels from `rasterizeStrokes`. */
export function encodePng(pixels: Uint8Array): Uint8Array {
  const idat = deflateSync(withFilterBytes(pixels));
  return Buffer.concat([PNG_SIGNATURE, chunk("IHDR", header()), chunk("IDAT", idat), chunk("IEND", new Uint8Array(0))]);
}

export function strokesToPng(strokes: readonly Stroke[]): Uint8Array {
  return encodePng(rasterizeStrokes(strokes));
}

/** One PNG per stage of the drawing, in drawing order, the last being the whole drawing. Never two identical PNGs. */
export function strokesToStagePngs(strokes: readonly Stroke[]): Uint8Array[] {
  const seen = new Set<string>();
  const pngs: Uint8Array[] = [];
  for (const pixels of rasterizeStages(strokes)) {
    const png = encodePng(pixels);
    const key = Buffer.from(png).toString("base64");
    if (seen.has(key)) continue;
    seen.add(key);
    pngs.push(png);
  }
  return pngs;
}
