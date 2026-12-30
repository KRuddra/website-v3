import type { CSSProperties, RefObject } from "react";
import { APP_ICON, slotContentRect, slotRect } from "@/lib/phoneLayout";
import type { GridSlot } from "@/types/phone";
import phoneStyles from "../phone.module.css";
import { rectStyle } from "../rectStyle";

interface HomeAppHostProps {
  slot: GridSlot;
  /** Accessible name of the button, e.g. "Open Notes". */
  label: string;
  open: boolean;
  buttonRef: RefObject<HTMLButtonElement | null>;
  onOpen: () => void;
}

/** The transparent button over a Home Screen icon that opens its app screen. */
export function HomeAppHost({ slot, label, open, buttonRef, onOpen }: HomeAppHostProps) {
  const block = slotRect(slot);
  const tile = slotContentRect(slot);
  return (
    <button
      ref={buttonRef}
      type="button"
      aria-label={label}
      aria-haspopup="dialog"
      aria-expanded={open}
      className={`${phoneStyles.tap} ${phoneStyles.tapButton}`}
      data-tap-id={slot.id}
      onClick={onOpen}
      style={
        {
          ...rectStyle(block),
          "--tile-x": `${tile.x - block.x}px`,
          "--tile-y": `${tile.y - block.y}px`,
          "--tile-size": `${tile.width}px`,
          "--tile-radius": `${APP_ICON.radius}px`,
        } as CSSProperties
      }
    />
  );
}
