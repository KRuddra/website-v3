import type { CSSProperties } from "react";
import { penColor, SIZE_LABELS, STROKE_SIZES } from "@/lib/guestbookPens";
import type { InkId, StrokeSize } from "@/types/guestbook";
import { useRovingRadios } from "./useRovingRadios";
import styles from "./safari.module.css";

interface SizePickerProps {
  size: StrokeSize;
  /** Dots are drawn in this colour, or as plain outlines while the eraser is in hand. */
  pen: InkId;
  eraser: boolean;
  onSize: (size: StrokeSize) => void;
  /** A post is in flight: picking does nothing. */
  locked?: boolean;
}

/** Thin, medium and thick as three round dots of growing diameter: a radio group, arrow keys move and select. */
export function SizePicker({ size, pen, eraser, onSize, locked = false }: SizePickerProps) {
  const { register, onKeyDown } = useRovingRadios(STROKE_SIZES, size, onSize, locked);
  const dotStyle = { "--pen": penColor(pen) } as CSSProperties;
  return (
    <div className={styles.sizes} role="radiogroup" aria-label="Pen size">
      {STROKE_SIZES.map((value) => (
        <button
          key={value}
          ref={register(value)}
          type="button"
          role="radio"
          aria-checked={size === value}
          aria-label={SIZE_LABELS[value]}
          tabIndex={size === value ? 0 : -1}
          className={styles.penButton}
          onClick={() => !locked && onSize(value)}
          onKeyDown={onKeyDown}
        >
          <span
            className={`${styles.penDot} ${styles[`sizeDot${value}`] ?? ""}`}
            style={dotStyle}
            data-selected={size === value}
            data-eraser={eraser ? "" : undefined}
          />
        </button>
      ))}
    </div>
  );
}
