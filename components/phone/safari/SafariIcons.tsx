import { StrokeIcon } from "../appScreen/AppScreenIcons";

/** Back chevron, 18px tall. */
export function BackChevronIcon() {
  return (
    <StrokeIcon viewBox="0 0 12 20" width={11} height={18}>
      <path d="M10 2 2 10l8 8" />
    </StrokeIcon>
  );
}

export function CloseIcon() {
  return (
    <StrokeIcon size={16} strokeWidth={2}>
      <path d="M6 6l12 12M18 6 6 18" />
    </StrokeIcon>
  );
}

/** List view: three horizontal lines, 18px. */
export function ListViewIcon() {
  return (
    <StrokeIcon size={18} strokeWidth={2}>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </StrokeIcon>
  );
}

/** Grid view: four squares in two rows, 18px. */
export function GridViewIcon() {
  return (
    <StrokeIcon size={18} strokeWidth={2}>
      <rect x="4" y="4" width="6.5" height="6.5" rx="1.5" />
      <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" />
      <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" />
      <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" />
    </StrokeIcon>
  );
}

/** Eraser: a tilted block with its rubbed edge and the line it works on, 20px. */
export function EraserIcon() {
  return (
    <StrokeIcon size={20} strokeWidth={2}>
      <path d="M8.5 19 4.4 14.9a1.6 1.6 0 0 1 0-2.2l8.3-8.3a1.6 1.6 0 0 1 2.2 0l4.7 4.7a1.6 1.6 0 0 1 0 2.2L12 19" />
      <path d="M8.2 8.9l6.9 6.9M8.5 19H20" />
    </StrokeIcon>
  );
}
