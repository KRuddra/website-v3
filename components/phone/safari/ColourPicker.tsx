import type { CSSProperties } from "react";
import { INKS } from "@/lib/guestbookPens";
import type { InkId } from "@/types/guestbook";
import { useRovingRadios } from "./useRovingRadios";
import styles from "./safari.module.css";

const INK_IDS: readonly InkId[] = INKS.map((ink) => ink.id);

interface ColourPickerProps {
  pen: InkId;
  /** The eraser is in hand: the checked colour stays checked, but its ring is dimmed. */
  eraser: boolean;
  onPen: (pen: InkId) => void;
  /** A post is in flight: picking does nothing. */
  locked?: boolean;
}

/** The ink colours as one radio group across the full width: arrow keys move and select. */
export function ColourPicker({ pen, eraser, onPen, locked = false }: ColourPickerProps) {
  const { register, onKeyDown } = useRovingRadios(INK_IDS, pen, onPen, locked);
  return (
    <div className={styles.colours} role="radiogroup" aria-label="Pen colour">
      {INKS.map(({ id, label, color }) => (
        <button
          key={id}
          ref={register(id)}
          type="button"
          role="radio"
          aria-checked={pen === id}
          aria-label={label}
          tabIndex={pen === id ? 0 : -1}
          className={styles.penButton}
          onClick={() => !locked && onPen(id)}
          onKeyDown={onKeyDown}
        >
          <span className={styles.penDot} style={{ "--pen": color } as CSSProperties} data-selected={pen === id} data-dim={pen === id && eraser ? "" : undefined} />
        </button>
      ))}
    </div>
  );
}
