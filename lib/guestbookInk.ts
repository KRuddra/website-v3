import { getStroke, getStrokePoints } from "perfect-freehand";
import type { StrokeOptions } from "perfect-freehand";
import type { Stroke } from "@/types/guestbook";
import { CANVAS_HEIGHT, CANVAS_WIDTH } from "./guestbookLimits";
import { strokeLength } from "./guestbookStrokes";
import { strokeWidthOf } from "./guestbookPens";

/**
 * How ink looks, in one place. `size` is set per stroke from its width.
 *
 * Pressure is simulated from speed (mouse and touch have none): slow is full width, fast is thinner.
 * The easing caps the radius at half the nominal width, so ink is never wider than its size. The moderator's
 * picture (see `guestbookRaster`) is filled from the very same outline (`strokeShape`), not from the raw points,
 * because streamline and the skipping of early points move the outline away from them.
 */
export const INK_OPTIONS = {
  thinning: 0.2,
  smoothing: 0.5,
  streamline: 0.45,
  simulatePressure: true,
  /** Without this the library stops a little short of the last point. */
  last: true,
  easing: (pressure: number): number => Math.min(pressure, 0.5),
} as const satisfies StrokeOptions;

/** The ends taper over these multiples of the width, so a stroke starts and finishes like a pen lifted. */
export const INK_TAPER_START = 0.4;
export const INK_TAPER_END = 0.8;
/** Neither taper may take more than this share of the stroke's length, so a short stroke keeps a body. */
export const INK_TAPER_MAX_SHARE = 0.3;

/** An ink stroke shorter than this many widths is drawn plain: tapering would leave it a sliver. */
export const INK_SHORT_STROKE = 8;

/**
 * Plain: constant width, round ends, no taper. The eraser is always drawn this way, so it wipes its full
 * width on screen and the rasteriser (which fills this same outline, less a pixel) never wipes more than the
 * page does. Short ink strokes use it too.
 */
export const PLAIN_OPTIONS = {
  thinning: 0,
  smoothing: 0.5,
  streamline: 0.2,
  simulatePressure: false,
  last: true,
  start: { cap: true, taper: 0 },
  end: { cap: true, taper: 0 },
} as const satisfies StrokeOptions;

type Outline = number[][];

function fmt(value: number): string {
  return String(Math.round(value * 10) / 10);
}

/** One quadratic curve of the outline path: start, control and end, as x, y pairs. */
export type OutlineCurve = readonly [number, number, number, number, number, number];

function midpoint(a: number[], b: number[]): [number, number] {
  return [((a[0] ?? 0) + (b[0] ?? 0)) / 2, ((a[1] ?? 0) + (b[1] ?? 0)) / 2];
}

/**
 * The curves the page draws for an outline: from the midpoint of the first edge, quadratic curves that use
 * each outline point as the control point and end at the midpoint of the edge after it. The path text and
 * the moderator's raster both come from this, so they cannot disagree.
 */
export function outlineCurves(outline: Outline): OutlineCurve[] {
  const curves: OutlineCurve[] = [];
  if (outline.length < 3) return curves;
  const count = outline.length;
  let [sx, sy] = midpoint(outline[0] as number[], outline[1] as number[]);
  for (let i = 1; i <= count; i += 1) {
    const point = outline[i % count] as number[];
    const [ex, ey] = midpoint(point, outline[(i + 1) % count] as number[]);
    curves.push([sx, sy, point[0] ?? 0, point[1] ?? 0, ex, ey]);
    sx = ex;
    sy = ey;
  }
  return curves;
}

/** A closed path through the outline points: quadratic curves between their midpoints, which keeps it smooth. */
export function outlineToPath(outline: Outline): string {
  const curves = outlineCurves(outline);
  const first = curves[0];
  if (!first) return "";
  let d = `M${fmt(first[0])},${fmt(first[1])}Q`;
  for (const [, , cx, cy, ex, ey] of curves) d += `${fmt(cx)},${fmt(cy)} ${fmt(ex)},${fmt(ey)} `;
  return `${d}Z`;
}

/** A filled circle as two arcs: a tap, whose outline the library cannot be trusted to size. */
function dotPath(x: number, y: number, width: number): string {
  const r = width / 2;
  return `M${fmt(x - r)},${fmt(y)}a${fmt(r)},${fmt(r)} 0 1 0 ${fmt(r * 2)},0a${fmt(r)},${fmt(r)} 0 1 0 ${fmt(-r * 2)},0Z`;
}

export function optionsFor(stroke: Stroke, width: number): StrokeOptions {
  const length = strokeLength(stroke);
  if (stroke.pen === "eraser" || length < width * INK_SHORT_STROKE) return { ...PLAIN_OPTIONS, size: width };
  const room = length * INK_TAPER_MAX_SHARE;
  return {
    ...INK_OPTIONS,
    size: width,
    start: { cap: true, taper: Math.min(width * INK_TAPER_START, room) },
    end: { cap: true, taper: Math.min(width * INK_TAPER_END, room) },
  };
}

function pointPairs(points: number[]): number[][] {
  const pairs: number[][] = [];
  for (let i = 0; i + 1 < points.length; i += 2) pairs.push([points[i] as number, points[i + 1] as number]);
  return pairs;
}

/** What the page fills for a stroke: a circle (a tap) or the library's outline. */
export type StrokeShape = { kind: "dot"; x: number; y: number; r: number } | { kind: "outline"; outline: Outline };

/**
 * The geometry of a stroke, the one thing the page's `inkPath`, the replay mask and the moderator's raster are
 * all built from. One point, or points that do not move, is a dot of the stroke's full width. Null when the
 * page draws nothing.
 */
export function strokeShape(stroke: Stroke): StrokeShape | null {
  const width = strokeWidthOf(stroke.pen, stroke.size);
  const { points } = stroke;
  if (points.length < 2) return null;
  if (points.length === 2 || strokeLength(stroke) < 1) return { kind: "dot", x: points[0] as number, y: points[1] as number, r: width / 2 };
  const outline = getStroke(pointPairs(points), optionsFor(stroke, width));
  return outline.length < 3 ? null : { kind: "outline", outline };
}

/** The filled outline of a stroke as a closed SVG path, in canvas space. The pad, the wall sheet and the grid tile all draw this. */
export function inkPath(stroke: Stroke): string {
  const shape = strokeShape(stroke);
  if (!shape) return "";
  return shape.kind === "dot" ? dotPath(shape.x, shape.y, shape.r * 2) : outlineToPath(shape.outline);
}

/** How far a flattened curve may stray from the true one, in canvas units. */
export const FLATTEN_TOLERANCE = 0.5;
const DOT_SEGMENTS = 48;
const MAX_CURVE_SEGMENTS = 64;

function appendCurve(out: number[], [sx, sy, cx, cy, ex, ey]: OutlineCurve, tolerance: number): void {
  // A quadratic strays from its chord by at most |start - 2 control + end| / 4; n pieces cut that by n squared.
  const bend = Math.hypot(sx - 2 * cx + ex, sy - 2 * cy + ey) / 4;
  const segments = Math.min(MAX_CURVE_SEGMENTS, Math.max(1, Math.ceil(Math.sqrt(bend / tolerance))));
  for (let k = 0; k < segments; k += 1) {
    const t = k / segments;
    const u = 1 - t;
    out.push(u * u * sx + 2 * u * t * cx + t * t * ex, u * u * sy + 2 * u * t * cy + t * t * ey);
  }
}

/**
 * The shape as a closed polygon, x and y interleaved, the curves cut into straight pieces within
 * `tolerance` of the page's curves. A dot is an inscribed polygon of the circle.
 */
export function flattenShape(shape: StrokeShape, tolerance: number = FLATTEN_TOLERANCE): number[] {
  const out: number[] = [];
  if (shape.kind === "dot") {
    for (let k = 0; k < DOT_SEGMENTS; k += 1) {
      const angle = (2 * Math.PI * k) / DOT_SEGMENTS;
      out.push(shape.x + shape.r * Math.cos(angle), shape.y + shape.r * Math.sin(angle));
    }
    return out;
  }
  for (const curve of outlineCurves(shape.outline)) appendCurve(out, curve, tolerance);
  return out;
}

/** The replay mask's line is at least this much wider than the ink. */
export const MASK_EXTRA_WIDTH = 12;
/** Beyond the farthest point of the outline from the centre line, the mask keeps this much to spare. */
const MASK_MARGIN = 2;

function distanceToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared === 0 ? 0 : Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / lengthSquared));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Farthest any vertex of the polygon is from the polyline (a lone point counts as a polyline of no length). */
function farthestFromLine(polygon: readonly number[], line: readonly number[][]): number {
  let farthest = 0;
  const vertices = polygon.length / 2;
  const segments = Math.max(1, line.length - 1);
  for (let v = 0; v < vertices; v += 1) {
    const px = polygon[v * 2] as number;
    const py = polygon[v * 2 + 1] as number;
    // Start the search where the vertex most likely is (the outline runs out along one side and back along the other),
    // and stop once a segment is no farther than the worst so far: only a new worst changes the answer.
    const fraction = v / vertices;
    const guess = Math.min(segments - 1, Math.floor((fraction < 0.5 ? fraction * 2 : (1 - fraction) * 2) * segments));
    let nearest = Number.POSITIVE_INFINITY;
    for (let step = 0; step < segments && nearest > farthest; step += 1) {
      const at = (guess + step) % segments;
      const a = line[at] as number[];
      const b = (line[at + 1] ?? a) as number[];
      nearest = Math.min(nearest, distanceToSegment(px, py, a[0] as number, a[1] as number, b[0] as number, b[1] as number));
    }
    farthest = Math.max(farthest, nearest);
  }
  return farthest;
}

export interface MaskGeometry {
  /** The centre line the replay draws on, an SVG path. */
  d: string;
  /** Stroke width that covers the whole outline when the line is round-capped. */
  width: number;
  /** The centre line's points: the library's smoothed points, the ones the outline is built on. */
  points: number[][];
}

/**
 * The replay mask's line. The outline follows the library's smoothed points, not the raw ones, and can sit well
 * away from the raw line when points are sparse; so the line runs through the smoothed points, and is as wide
 * as the outline's farthest vertex needs (never less than the ink plus `MASK_EXTRA_WIDTH`). Once the mask is
 * drawn in full it covers the whole outline, so the mask can never show less than the page shows at rest.
 */
export function maskGeometry(stroke: Stroke): MaskGeometry {
  const width = strokeWidthOf(stroke.pen, stroke.size);
  const floor = width + MASK_EXTRA_WIDTH;
  const shape = strokeShape(stroke);
  const first = stroke.points.length >= 2 ? ([stroke.points[0] as number, stroke.points[1] as number] as number[]) : undefined;
  if (!shape || shape.kind === "dot" || !first) {
    return { d: first ? `M ${fmt(first[0] as number)} ${fmt(first[1] as number)} l 0.01 0` : "", width: floor, points: first ? [first] : [] };
  }
  const points = getStrokePoints(pointPairs(stroke.points), optionsFor(stroke, width)).map((p) => [p.point[0] as number, p.point[1] as number]);
  const d = points.map(([x, y], i) => `${i === 0 ? "M" : "L"} ${fmt(x as number)} ${fmt(y as number)}`).join(" ");
  const reach = farthestFromLine(flattenShape(shape), points);
  return { d, width: Math.max(floor, 2 * (reach + MASK_MARGIN)), points };
}

export interface StrokeBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The stroke's points grown by its width on every side (and kept to the canvas): the replay mask's extent. */
export function strokeBox(stroke: Stroke): StrokeBox {
  const margin = strokeWidthOf(stroke.pen, stroke.size);
  let minX = CANVAS_WIDTH;
  let minY = CANVAS_HEIGHT;
  let maxX = 0;
  let maxY = 0;
  for (let i = 0; i + 1 < stroke.points.length; i += 2) {
    const x = stroke.points[i] as number;
    const y = stroke.points[i + 1] as number;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  const x = Math.max(0, minX - margin);
  const y = Math.max(0, minY - margin);
  return { x, y, width: Math.min(CANVAS_WIDTH, maxX + margin) - x, height: Math.min(CANVAS_HEIGHT, maxY + margin) - y };
}
