import type { ReactNode } from "react";
import {
  CORNER_SMOOTHING,
  FRAME,
  FRAME_FONT_STACK,
  FRAME_RIM_WIDTH,
  ISLAND,
  SCREEN,
  STATUS_Z_INDEX,
  HOME_WALLPAPER_BACKGROUND,
} from "@/lib/phoneLayout";
import { squirclePath, squircleRingPath } from "@/lib/squircle";
import { rectStyle } from "./rectStyle";
import styles from "./phone.module.css";

interface PhoneFrameProps {
  /** Element id, so in-page links can point at the phone. */
  id?: string;
  children: ReactNode;
}

const FRAME_SHAPE = {
  width: FRAME.width,
  height: FRAME.height,
  cornerRadius: FRAME.radius,
  cornerSmoothing: CORNER_SMOOTHING,
};

const FRAME_CLIP = `path("${squirclePath(FRAME_SHAPE)}")`;
const RIM_CLIP = `path(evenodd, "${squircleRingPath(FRAME_SHAPE, FRAME_RIM_WIDTH)}")`;
const SCREEN_CLIP = `path("${squirclePath({
  width: SCREEN.width,
  height: SCREEN.height,
  cornerRadius: SCREEN.radius,
  cornerSmoothing: CORNER_SMOOTHING,
})}")`;

export function PhoneFrame({ id, children }: PhoneFrameProps) {
  return (
    // The shadow sits on a wrapper because the body's clip-path would cut it off.
    <div
      id={id}
      className={styles.frameShadow}
      style={{ width: FRAME.width, height: FRAME.height }}
    >
      <div
        className={styles.frame}
        style={{ width: FRAME.width, height: FRAME.height, clipPath: FRAME_CLIP }}
      >
        <span aria-hidden="true" className={styles.frameRim} style={{ clipPath: RIM_CLIP }} />
        <div
          className={styles.screen}
          style={{
            position: "absolute",
            left: FRAME.padding,
            top: FRAME.padding,
            width: SCREEN.width,
            height: SCREEN.height,
            clipPath: SCREEN_CLIP,
            background: HOME_WALLPAPER_BACKGROUND,
            overflow: "hidden",
            fontFamily: FRAME_FONT_STACK,
          }}
        >
          <div
            aria-hidden="true"
            style={{ ...rectStyle(ISLAND), zIndex: STATUS_Z_INDEX, background: "#000", borderRadius: ISLAND.height / 2 }}
          />
          {children}
        </div>
      </div>
    </div>
  );
}
