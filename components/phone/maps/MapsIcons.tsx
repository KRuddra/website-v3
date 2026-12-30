import { PIN_GLYPHS } from "@/lib/placePins";
import type { PlaceCategory } from "@/types/places";
import { StrokeIcon } from "../appScreen/AppScreenIcons";

export function BackChevronIcon() {
  return (
    <StrokeIcon size={18} strokeWidth={2}>
      <path d="m15 5-7 7 7 7" />
    </StrokeIcon>
  );
}

/** The row's open/closed hint: points down, turned half a revolution by CSS when the row is open. */
export function ChevronDownIcon() {
  return (
    <StrokeIcon size={20} strokeWidth={2}>
      <path d="m6 9 6 6 6-6" />
    </StrokeIcon>
  );
}

export function MapFoldIcon({ size = 24 }: { size?: number }) {
  return (
    <StrokeIcon size={size} strokeWidth={1.75}>
      <path d="M9 4 3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5zM9 4v13.5M15 6.5V20" />
    </StrokeIcon>
  );
}

/** The category's glyph (briefcase, graduation cap, house) in the current text colour. */
export function CategoryGlyph({ category, size = 18, strokeWidth = 2.25 }: { category: PlaceCategory; size?: number; strokeWidth?: number }) {
  return (
    <StrokeIcon size={size} strokeWidth={strokeWidth}>
      {PIN_GLYPHS[category].map((d) => (
        <path key={d} d={d} />
      ))}
    </StrokeIcon>
  );
}

/** Four corners of a frame: "fit the map to this view". */
export function FitViewIcon() {
  return (
    <StrokeIcon size={18} strokeWidth={2}>
      <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />
    </StrokeIcon>
  );
}

export function ZoomInIcon() {
  return (
    <StrokeIcon size={18} strokeWidth={2}>
      <path d="M12 5v14M5 12h14" />
    </StrokeIcon>
  );
}

export function ZoomOutIcon() {
  return (
    <StrokeIcon size={18} strokeWidth={2}>
      <path d="M5 12h14" />
    </StrokeIcon>
  );
}
