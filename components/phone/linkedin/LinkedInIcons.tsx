import { StrokeIcon } from "../appScreen/AppScreenIcons";
import type { IconProps } from "../appScreen/AppScreenIcons";

export function ArrowRightIcon({ size = 12, className }: IconProps) {
  return (
    <StrokeIcon size={size} className={className}>
      <path d="M5 12h14M13 6l6 6-6 6" />
    </StrokeIcon>
  );
}

export function DiamondIcon({ size = 14 }: IconProps) {
  return (
    <StrokeIcon size={size} strokeWidth={1.8}>
      <path d="M12 3l9 9-9 9-9-9z" />
    </StrokeIcon>
  );
}

export function FolderIcon({ size = 14 }: IconProps) {
  return (
    <StrokeIcon size={size} strokeWidth={1.8}>
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    </StrokeIcon>
  );
}

/** The outline shield with a check that sits after a verified name. */
export function VerifiedIcon() {
  return (
    <svg role="img" aria-label="Verified" viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 2.5 4.5 5.5v6c0 4.8 3.2 8.8 7.5 10 4.3-1.2 7.5-5.2 7.5-10v-6z" />
      <path d="m8.5 12 2.5 2.5 4.5-5" />
    </svg>
  );
}

/** Default company logo: a building with window cut-outs. */
export function BuildingGlyph() {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width={20} height={20} fill="currentColor" fillRule="evenodd">
      <path d="M6 3h9v18H6zM15 9h4v12h-4z M7.25 6h1.5v1.5h-1.5z M10.25 6h1.5v1.5h-1.5z M13.25 6h1.5v1.5h-1.5z M7.25 10h1.5v1.5h-1.5z M10.25 10h1.5v1.5h-1.5z M13.25 10h1.5v1.5h-1.5z" />
    </svg>
  );
}

/** Default school logo: a graduation cap. */
export function SchoolGlyph() {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width={20} height={20} fill="currentColor">
      <path d="M12 4 1.5 9.5 12 15l8.5-4.45V17H22V9.5zM5.5 13.3V17c0 1.7 2.9 3 6.5 3s6.5-1.3 6.5-3v-3.7L12 16.7z" />
    </svg>
  );
}
