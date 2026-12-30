import type { ReactNode } from "react";

export interface IconProps {
  size?: number;
  className?: string;
}

interface StrokeIconProps extends IconProps {
  viewBox?: string;
  strokeWidth?: number;
  width?: number;
  height?: number;
  children: ReactNode;
}

/** All icons are decorative: the control or text beside them carries the name. */
export function StrokeIcon({
  size = 14,
  width,
  height,
  viewBox = "0 0 24 24",
  strokeWidth = 2,
  className,
  children,
}: StrokeIconProps) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox={viewBox}
      width={width ?? size}
      height={height ?? size}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      {children}
    </svg>
  );
}

export function ChevronLeftIcon() {
  return (
    <StrokeIcon viewBox="0 0 12 20" width={12} height={20}>
      <path d="M10 2 2 10l8 8" />
    </StrokeIcon>
  );
}

export function ExternalLinkIcon({ size, className }: IconProps) {
  return (
    <StrokeIcon size={size} className={className}>
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3" />
    </StrokeIcon>
  );
}
