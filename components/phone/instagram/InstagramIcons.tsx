import { useId } from "react";
import type { ReactNode } from "react";

/** Decorative icons are `aria-hidden`; only the default avatar is exposed, as an image. */

interface IconProps {
  className?: string;
}

const GRID_CELLS = [0, 1, 2] as const;

export function DefaultAvatar({ className }: IconProps) {
  // SVG ids are page-global; a unique one keeps two avatars from sharing a clip.
  const clipId = useId();
  return (
    <svg viewBox="0 0 66 66" width={66} height={66} role="img" aria-label="Default profile picture" className={className}>
      <defs>
        <clipPath id={clipId}>
          <circle cx="33" cy="33" r="33" />
        </clipPath>
      </defs>
      <circle cx="33" cy="33" r="33" fill="var(--ig-avatar-bg)" />
      <g clipPath={`url(#${clipId})`} fill="var(--ig-avatar-fg)">
        <circle cx="33" cy="27.2" r="13.3" />
        <ellipse cx="33" cy="66" rx="25" ry="22" />
      </g>
    </svg>
  );
}

function HiddenSvg({ className, children }: IconProps & { children: ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 14 14"
      width={14}
      height={14}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      {children}
    </svg>
  );
}

export function GridIcon({ className }: IconProps) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 14 14" width={14} height={14} fill="currentColor" className={className}>
      {GRID_CELLS.flatMap((row) =>
        GRID_CELLS.map((col) => (
          <rect key={`${row}-${col}`} x={col * 5} y={row * 5} width={3.4} height={3.4} rx={0.8} />
        )),
      )}
    </svg>
  );
}

export function RepostsIcon({ className }: IconProps) {
  return (
    <HiddenSvg className={className}>
      <path d="M2 6.5V5.5a2 2 0 0 1 2-2h7.5M9.5 1.5l2 2-2 2M12 7.5v1a2 2 0 0 1-2 2H2.5M4.5 12.5l-2-2 2-2" />
    </HiddenSvg>
  );
}

export function TaggedIcon({ className }: IconProps) {
  return (
    <HiddenSvg className={className}>
      <rect x="1.5" y="2.5" width="11" height="10" rx="2.5" />
      <path d="M5.5 2.5V1.5h3v1" />
      <circle cx="7" cy="6.3" r="1.5" />
      <path d="M4.3 10.8c.4-1.3 1.4-2 2.7-2s2.3.7 2.7 2" />
    </HiddenSvg>
  );
}

export function LockIcon({ className }: IconProps) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 30 38"
      width={30}
      height={38}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinejoin="round"
      className={className}
    >
      <rect x="0.75" y="15.25" width="28.5" height="22" rx="5" />
      <path d="M7 15V10a8 8 0 0 1 16 0v5" />
    </svg>
  );
}
