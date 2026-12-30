import type { Stroke } from "@/types/guestbook";
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  MAX_POINTS_PER_DRAWING,
  MAX_POINTS_PER_STROKE,
  MIN_POINT_DISTANCE,
  REPLAY_GAP_MS,
  REPLAY_MAX_MS,
  REPLAY_MIN_STROKE_MS,
  REPLAY_UNITS_PER_MS,
} from "./guestbookLimits";

/** True when at least one stroke is ink: a drawing of eraser strokes alone shows nothing. */
export function hasInk(strokes: readonly Stroke[]): boolean {
  return strokes.some((stroke) => stroke.pen !== "eraser");
}

function clamp(value: number, max: number): number {
  return Math.min(max, Math.max(0, value));
}

/**
 * Add a point to a stroke: clamped to the canvas, rounded, and dropped when closer than the minimum
 * distance to the last kept point. `pointBudget` is how many more points the whole drawing may take.
 * Returns the same stroke when nothing is added.
 */
export function appendPoint(stroke: Stroke, x: number, y: number, pointBudget: number = MAX_POINTS_PER_DRAWING): Stroke {
  const count = stroke.points.length / 2;
  if (count >= MAX_POINTS_PER_STROKE || pointBudget <= 0) return stroke;
  const px = Math.round(clamp(x, CANVAS_WIDTH));
  const py = Math.round(clamp(y, CANVAS_HEIGHT));
  if (count > 0) {
    const lastX = stroke.points[stroke.points.length - 2] ?? 0;
    const lastY = stroke.points[stroke.points.length - 1] ?? 0;
    if (Math.hypot(px - lastX, py - lastY) < MIN_POINT_DISTANCE) return stroke;
  }
  return { ...stroke, points: [...stroke.points, px, py] };
}

/**
 * The same thinning `appendPoint` applies while drawing, for strokes that arrive from elsewhere: a point
 * closer than the minimum distance to the previous kept point is dropped; the first point always stays,
 * so a single-point dot survives. Strokes that are not whole x, y pairs are returned as they are, for
 * validation to refuse.
 */
export function thinStroke(stroke: Stroke): Stroke {
  const { points } = stroke;
  if (points.length < 4 || points.length % 2 !== 0) return stroke;
  const kept: number[] = [points[0] as number, points[1] as number];
  for (let i = 2; i < points.length; i += 2) {
    const x = points[i] as number;
    const y = points[i + 1] as number;
    const lastX = kept[kept.length - 2] as number;
    const lastY = kept[kept.length - 1] as number;
    if (Math.hypot(x - lastX, y - lastY) >= MIN_POINT_DISTANCE) kept.push(x, y);
  }
  return kept.length === points.length ? stroke : { ...stroke, points: kept };
}

function fmt(value: number): string {
  return String(Math.round(value * 10) / 10);
}

/**
 * SVG path of a stroke's centre line: a dot for one point, else quadratic curves through the midpoints.
 * The replay's mask draws it; the ink itself is `inkPath`.
 */
export function strokePath(stroke: Stroke): string {
  const { points } = stroke;
  const count = points.length / 2;
  if (count === 0) return "";
  const at = (i: number): [number, number] => [points[i * 2] ?? 0, points[i * 2 + 1] ?? 0];
  const [x0, y0] = at(0);
  if (count === 1) return `M ${fmt(x0)} ${fmt(y0)} l 0.01 0`;
  let d = `M ${fmt(x0)} ${fmt(y0)}`;
  for (let i = 1; i < count - 1; i += 1) {
    const [cx, cy] = at(i);
    const [nx, ny] = at(i + 1);
    d += ` Q ${fmt(cx)} ${fmt(cy)} ${fmt((cx + nx) / 2)} ${fmt((cy + ny) / 2)}`;
  }
  const [lx, ly] = at(count - 1);
  return `${d} L ${fmt(lx)} ${fmt(ly)}`;
}

export function strokeLength(stroke: Stroke): number {
  let length = 0;
  for (let i = 2; i < stroke.points.length; i += 2) {
    length += Math.hypot((stroke.points[i] ?? 0) - (stroke.points[i - 2] ?? 0), (stroke.points[i + 1] ?? 0) - (stroke.points[i - 1] ?? 0));
  }
  return length;
}

export interface ReplayTiming {
  delayMs: number;
  durationMs: number;
}

/**
 * When each stroke starts and how long it takes. Duration follows length with a floor, strokes are
 * separated by a gap, and the whole thing is scaled down to fit `totalMs` (the cap wins over the floor).
 */
export function replayTimings(strokes: Stroke[], totalMs: number = REPLAY_MAX_MS): ReplayTiming[] {
  const raw = strokes.map((s) => Math.max(REPLAY_MIN_STROKE_MS, strokeLength(s) / REPLAY_UNITS_PER_MS));
  const rawTotal = raw.reduce((sum, d) => sum + d, 0) + REPLAY_GAP_MS * Math.max(0, strokes.length - 1);
  const scale = rawTotal > totalMs ? totalMs / rawTotal : 1;
  let cursor = 0;
  return raw.map((duration) => {
    const timing = { delayMs: Math.round(cursor * scale), durationMs: Math.max(1, Math.round(duration * scale)) };
    cursor += duration + REPLAY_GAP_MS;
    return timing;
  });
}

/** End of the last stroke, in ms. */
export function replayTotalMs(timings: ReplayTiming[]): number {
  return timings.reduce((end, t) => Math.max(end, t.delayMs + t.durationMs), 0);
}

export function totalPoints(strokes: Stroke[]): number {
  return strokes.reduce((sum, s) => sum + s.points.length / 2, 0);
}

/** Map a client point into the canvas space through the element's rect, so CSS scaling does not matter. */
export function pointToCanvas(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
): { x: number; y: number } {
  if (rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
  return {
    x: ((clientX - rect.left) / rect.width) * CANVAS_WIDTH,
    y: ((clientY - rect.top) / rect.height) * CANVAS_HEIGHT,
  };
}
