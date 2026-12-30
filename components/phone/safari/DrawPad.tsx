import { useRef } from "react";
import type { PointerEvent } from "react";
import { pointToCanvas } from "@/lib/guestbookStrokes";
import type { GuestbookAction, Stroke } from "@/types/guestbook";
import { GuestbookStrokes } from "./GuestbookStrokes";
import styles from "./safari.module.css";

interface DrawPadProps {
  strokes: Stroke[];
  dispatch: (action: GuestbookAction) => void;
  /** A post is in flight: the pad ignores new strokes. */
  locked?: boolean;
}

export function padLabel(count: number): string {
  return `Drawing pad. ${count} ${count === 1 ? "stroke" : "strokes"}.`;
}

/**
 * The drawing pad. One stroke per pointer down-to-up, only for the primary pointer; a tap makes a dot.
 * Points go through the element's rect, so the phone's CSS scale does not matter.
 */
export function DrawPad({ strokes, dispatch, locked = false }: DrawPadProps) {
  const activePointer = useRef<number | null>(null);

  function canvasPoint(event: PointerEvent<HTMLDivElement>): { x: number; y: number } {
    return pointToCanvas(event.clientX, event.clientY, event.currentTarget.getBoundingClientRect());
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>): void {
    if (locked || !event.isPrimary || activePointer.current !== null) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    activePointer.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    const { x, y } = canvasPoint(event);
    dispatch({ type: "beginStroke", x, y });
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>): void {
    if (event.pointerId !== activePointer.current) return;
    const { x, y } = canvasPoint(event);
    dispatch({ type: "extendStroke", x, y });
  }

  function onPointerEnd(event: PointerEvent<HTMLDivElement>): void {
    if (event.pointerId !== activePointer.current) return;
    activePointer.current = null;
    dispatch({ type: "endStroke" });
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }

  return (
    <div
      className={styles.pad}
      role="img"
      aria-label={padLabel(strokes.length)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onLostPointerCapture={onPointerEnd}
    >
      <GuestbookStrokes strokes={strokes} />
      {strokes.length === 0 ? <span className={styles.padHint}>Draw here</span> : null}
    </div>
  );
}
