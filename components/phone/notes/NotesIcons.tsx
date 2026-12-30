import { StrokeIcon } from "../appScreen/AppScreenIcons";

/** Back chevron. Decorative: the button beside it carries the name. */
export function NotesChevronIcon() {
  return (
    <StrokeIcon viewBox="0 0 8 14" width={8} height={14} strokeWidth={1.8}>
      <path d="M7 1 1 7l6 6" />
    </StrokeIcon>
  );
}

/** Three dots of the "..." button, 4px across at a 7.8px pitch. Decorative. */
export function NotesDotsIcon() {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 19.6 4" width={19.6} height={4} fill="currentColor">
      <circle cx="2" cy="2" r="2" />
      <circle cx="9.8" cy="2" r="2" />
      <circle cx="17.6" cy="2" r="2" />
    </svg>
  );
}
