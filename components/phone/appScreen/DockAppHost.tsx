import type { CSSProperties, RefObject } from "react";
import { DOCK_ICON, dockIconPosition, dockTapId, dockTapRect } from "@/lib/phoneLayout";
import phoneStyles from "../phone.module.css";
import { rectStyle } from "../rectStyle";

interface DockAppHostProps {
  /** Dock icon index (the icon itself is drawn by `Dock`). */
  index: number;
  /** Accessible name of the button, e.g. "Open Claude". */
  label: string;
  open: boolean;
  buttonRef: RefObject<HTMLButtonElement | null>;
  onOpen: () => void;
}

/** The transparent button over a dock icon that opens its app screen; it is also that icon's hover region. */
export function DockAppHost({ index, label, open, buttonRef, onOpen }: DockAppHostProps) {
  const block = dockTapRect(index);
  const tile = dockIconPosition(index);
  return (
    <button
      ref={buttonRef}
      type="button"
      aria-label={label}
      aria-haspopup="dialog"
      aria-expanded={open}
      className={`${phoneStyles.tap} ${phoneStyles.tapButton}`}
      data-tap-id={dockTapId(index)}
      onClick={onOpen}
      style={
        {
          ...rectStyle(block),
          "--tile-x": `${tile.x - block.x}px`,
          "--tile-y": `${tile.y - block.y}px`,
          "--tile-size": `${tile.width}px`,
          "--tile-radius": `${DOCK_ICON.radius}px`,
        } as CSSProperties
      }
    />
  );
}
