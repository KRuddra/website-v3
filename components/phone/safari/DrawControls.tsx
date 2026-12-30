import type { InkId, StrokeSize } from "@/types/guestbook";
import { ColourPicker } from "./ColourPicker";
import { EraserIcon } from "./SafariIcons";
import { SizePicker } from "./SizePicker";
import styles from "./safari.module.css";

interface DrawControlsProps {
  pen: InkId;
  size: StrokeSize;
  eraser: boolean;
  hasStrokes: boolean;
  onPen: (pen: InkId) => void;
  onSize: (size: StrokeSize) => void;
  onEraser: (on: boolean) => void;
  onUndo: () => void;
  onClear: () => void;
  /** A post is in flight: every tool does nothing. */
  locked?: boolean;
}

/** Two 44px rows under the pad: the colours; then sizes, the eraser, Undo and Clear. */
export function DrawControls({ pen, size, eraser, hasStrokes, onPen, onSize, onEraser, onUndo, onClear, locked = false }: DrawControlsProps) {
  const canEdit = hasStrokes && !locked;
  return (
    <div className={styles.tools}>
      <ColourPicker pen={pen} eraser={eraser} onPen={onPen} locked={locked} />
      <div className={styles.toolRow}>
        <SizePicker size={size} pen={pen} eraser={eraser} onSize={onSize} locked={locked} />
        <button
          type="button"
          className={styles.toolButton}
          aria-label="Eraser"
          aria-pressed={eraser}
          onClick={() => !locked && onEraser(!eraser)}
        >
          <span className={styles.toolFace}>
            <EraserIcon />
          </span>
        </button>
        <div className={styles.drawActions}>
          <button type="button" className={styles.actionButton} aria-disabled={!canEdit} onClick={() => canEdit && onUndo()}>
            Undo
          </button>
          <button type="button" className={styles.actionButton} aria-disabled={!canEdit} onClick={() => canEdit && onClear()}>
            Clear
          </button>
        </div>
      </div>
    </div>
  );
}
