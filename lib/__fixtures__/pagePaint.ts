import type { Stroke } from "@/types/guestbook";
import { inkPath } from "../guestbookInk";
import { INKS } from "../guestbookPens";
import { RASTER_HEIGHT, RASTER_WIDTH } from "../guestbookRaster";

/**
 * A second, deliberately separate way to see what the page shows, for tests: it parses the SVG path text the
 * page is given (`inkPath`), cuts every curve into many straight pieces, and fills each row's pixel centres
 * exactly (non-zero winding, the SVG default), with no margin of any kind.
 */

type Point = readonly [number, number];

const CURVE_PIECES = 32;
const CIRCLE_PIECES = 360;

function numbersIn(text: string): number[] {
  return (text.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
}

/** The closed polygon the page's path draws: an M/Q/Z outline or the two-arc circle of a dot. */
export function pagePolygon(stroke: Stroke): Point[] {
  const d = inkPath(stroke);
  if (d === "") return [];
  const n = numbersIn(d);
  if (d.includes("a")) {
    const r = n[2] as number;
    const cx = (n[0] as number) + r;
    const cy = n[1] as number;
    return Array.from({ length: CIRCLE_PIECES }, (_, k): Point => [cx + r * Math.cos((2 * Math.PI * k) / CIRCLE_PIECES), cy + r * Math.sin((2 * Math.PI * k) / CIRCLE_PIECES)]);
  }
  const out: Point[] = [];
  let sx = n[0] as number;
  let sy = n[1] as number;
  for (let i = 2; i + 3 < n.length; i += 4) {
    const cx = n[i] as number;
    const cy = n[i + 1] as number;
    const ex = n[i + 2] as number;
    const ey = n[i + 3] as number;
    for (let k = 0; k < CURVE_PIECES; k++) {
      const t = k / CURVE_PIECES;
      const u = 1 - t;
      out.push([u * u * sx + 2 * u * t * cx + t * t * ex, u * u * sy + 2 * u * t * cy + t * t * ey]);
    }
    sx = ex;
    sy = ey;
  }
  return out;
}

/** Winding-number fill of the polygon at every pixel centre of the raster: calls `paint(index)` for each pixel inside. */
function fillExact(polygon: readonly Point[], paint: (index: number) => void): void {
  if (polygon.length < 3) return;
  const scale = 1000 / RASTER_WIDTH;
  let top = Infinity;
  let bottom = -Infinity;
  for (const [, y] of polygon) {
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  for (let row = Math.max(0, Math.floor(top / scale - 1)); row <= Math.min(RASTER_HEIGHT - 1, Math.ceil(bottom / scale + 1)); row++) {
    const y = (row + 0.5) * scale;
    const crossings: Array<[number, number]> = [];
    for (let i = 0; i < polygon.length; i++) {
      const [ax, ay] = polygon[i] as Point;
      const [bx, by] = polygon[(i + 1) % polygon.length] as Point;
      if (ay <= y === by <= y) continue;
      crossings.push([ax + ((y - ay) * (bx - ax)) / (by - ay), by > ay ? 1 : -1]);
    }
    crossings.sort((p, q) => p[0] - q[0]);
    let at = 0;
    let winding = 0;
    for (let col = 0; col < RASTER_WIDTH; col++) {
      const x = (col + 0.5) * scale;
      while (at < crossings.length && (crossings[at] as [number, number])[0] <= x) winding += (crossings[at++] as [number, number])[1];
      if (winding !== 0) paint(row * RASTER_WIDTH + col);
    }
  }
}

/** The page's picture at the raster's pixel centres: -1 for paper, else the index of the ink showing. */
export function pageInkMap(strokes: readonly Stroke[]): Int8Array {
  const map = new Int8Array(RASTER_WIDTH * RASTER_HEIGHT).fill(-1);
  for (const stroke of strokes) {
    const ink = stroke.pen === "eraser" ? -1 : INKS.findIndex((i) => i.id === stroke.pen);
    fillExact(pagePolygon(stroke), (index) => {
      map[index] = ink;
    });
  }
  return map;
}
