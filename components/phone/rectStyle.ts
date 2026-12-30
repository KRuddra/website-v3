import type { CSSProperties } from "react";
import type { Rect } from "@/types/phone";

/** Absolute-position style for a rect (CSS px). */
export function rectStyle(rect: Rect): CSSProperties {
  return {
    position: "absolute",
    left: rect.x,
    top: rect.y,
    width: rect.width,
    height: rect.height,
  };
}
