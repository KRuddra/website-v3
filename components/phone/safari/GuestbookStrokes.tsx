import { memo, useId, useMemo } from "react";
import type { CSSProperties } from "react";
import { inkPath, maskGeometry, strokeBox } from "@/lib/guestbookInk";
import { penColor } from "@/lib/guestbookPens";
import type { ReplayTiming } from "@/lib/guestbookStrokes";
import { CANVAS_HEIGHT, CANVAS_WIDTH } from "@/lib/guestbookLimits";
import type { Stroke } from "@/types/guestbook";
import styles from "./safari.module.css";

/** The eraser paints the paper itself, whatever surface the drawing sits on. */
function fillOf(stroke: Stroke): string {
  return stroke.pen === "eraser" ? "var(--gb-paper)" : penColor(stroke.pen);
}

interface StrokePathProps {
  stroke: Stroke;
  /** The id of this stroke's replay mask; used only with `timing`. */
  maskId: string;
  timing?: ReplayTiming;
  baseDelayMs: number;
}

/**
 * One stroke, as a filled outline. In a replay it sits behind a mask: the stroke's centre line, drawn on
 * by the CSS dash animation, so the ink is revealed along the line. Memoised on the stroke object, so a
 * live stroke does not redraw the finished ones.
 */
const StrokePath = memo(function StrokePath({ stroke, maskId, timing, baseDelayMs }: StrokePathProps) {
  const d = useMemo(() => inkPath(stroke), [stroke]);
  // Only a replay needs the mask's line; it follows the smoothed points the outline is built on and is wide enough to cover it.
  const replaying = timing !== undefined;
  const mask = useMemo(() => (replaying ? maskGeometry(stroke) : null), [stroke, replaying]);
  const ink = <path d={d} style={{ fill: fillOf(stroke) }} mask={timing ? `url(#${maskId})` : undefined} />;
  if (!timing || !mask) return ink;
  const box = strokeBox(stroke);
  const delay = { "--gb-delay": `${baseDelayMs + timing.delayMs}ms`, "--gb-dur": `${timing.durationMs}ms` } as CSSProperties;
  return (
    <>
      <mask id={maskId} maskUnits="userSpaceOnUse" x={box.x} y={box.y} width={box.width} height={box.height}>
        <path d={mask.d} pathLength={1} strokeWidth={mask.width} style={delay} />
      </mask>
      {ink}
    </>
  );
});

interface GuestbookStrokesProps {
  strokes: Stroke[];
  /** Per-stroke replay timings; omit to draw the strokes at rest. */
  timings?: ReplayTiming[];
  /** Added to every stroke's delay (the new entry waits for its row to open). */
  baseDelayMs?: number;
  /** Change to restart the replay: the svg remounts. */
  replayKey?: number;
}

/** The drawing as SVG paths in the 1000 x 750 canvas space; the pad, the wall sheet and the grid tile share it. */
export function GuestbookStrokes({ strokes, timings, baseDelayMs = 0, replayKey = 0 }: GuestbookStrokesProps) {
  // Mask ids are referenced by url(#id) across the whole page: unique per drawing (useId) and per stroke. Colons are not safe in a url().
  const idBase = useId().replace(/:/g, "");
  return (
    <svg
      key={replayKey}
      className={styles.strokes}
      viewBox={`0 0 ${CANVAS_WIDTH} ${CANVAS_HEIGHT}`}
      aria-hidden="true"
      focusable="false"
      data-replay={timings ? "" : undefined}
    >
      {strokes.map((stroke, i) => (
        <StrokePath key={i} stroke={stroke} maskId={`${idBase}-m${i}`} timing={timings?.[i]} baseDelayMs={baseDelayMs} />
      ))}
    </svg>
  );
}
