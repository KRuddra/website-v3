"use client";

import { useRef } from "react";
import type { CSSProperties, ReactNode } from "react";
import {
  LOCK,
  LOCK_EDGE,
  LOCK_Z_INDEX,
  PULL_HANDLE,
  formatLockDate,
} from "@/lib/lockScreen";
import { STATUS, topForBaseline } from "@/lib/phoneLayout";
import { formatStatusTime } from "@/lib/statusClock";
import { LockClock } from "./LockClock";
import { WallpaperBack, WallpaperFront } from "./LockWallpaper";
import { useLockGesture } from "./useLockGesture";
import { useMinuteNow } from "./useMinuteNow";
import styles from "./lockScreen.module.css";

const CARRIER_LINE_HEIGHT = 14;

/** The glass edge's measurements, handed to lockScreen.module.css. */
const EDGE_VARS = {
  "--edge-height": `${LOCK_EDGE.height}px`,
  "--edge-radius": `${LOCK_EDGE.radius}px`,
  "--edge-blur": `${LOCK_EDGE.blur}px`,
  "--edge-clear": LOCK_EDGE.clear,
  "--edge-tint": LOCK_EDGE.tint,
  "--edge-light": LOCK_EDGE.light,
} as CSSProperties;

function FlashlightIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M8 2.5h8v3.2l-2 3.3v12a1.5 1.5 0 0 1-1.5 1.5h-1A1.5 1.5 0 0 1 10 21V9L8 5.7z"
        fill="#fff"
      />
      <rect
        x="11.2"
        y="12"
        width="1.6"
        height="3.4"
        rx="0.8"
        fill="#000"
        fillOpacity="0.55"
      />
    </svg>
  );
}

function CameraIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="21"
      height="21"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M9.2 4.5h5.6l1.5 2.2H19a2.5 2.5 0 0 1 2.5 2.5v8.3a2.5 2.5 0 0 1-2.5 2.5H5a2.5 2.5 0 0 1-2.5-2.5V9.2A2.5 2.5 0 0 1 5 6.7h2.7z"
        fill="#fff"
      />
      <circle
        cx="12"
        cy="13"
        r="3.6"
        fill="none"
        stroke="#000"
        strokeOpacity="0.6"
        strokeWidth="1.6"
      />
    </svg>
  );
}

/** A glass circle at the bottom, as on the iPhone; decoration only, so drags pass through it. */
function QuickAction({
  centerX,
  children,
}: {
  centerX: number;
  children: ReactNode;
}) {
  const { size, centerY } = LOCK.quickActions;
  return (
    <span
      aria-hidden="true"
      className={styles.quickAction}
      style={{
        left: centerX - size / 2,
        top: centerY - size / 2,
        width: size,
        height: size,
      }}
    >
      {children}
    </span>
  );
}

/** "10:52" in the visitor's convention, or nothing before the first client render. */
function clockText(now: Date | null): string {
  if (now === null) return "";
  try {
    return formatStatusTime(now);
  } catch (error) {
    // Intl produced no hour and minute: leave the clock empty rather than break the screen.
    if (error instanceof RangeError) return "";
    throw error;
  }
}

/**
 * The Lock Screen, in front of the Home Screen until it is swiped up (or clicked, or opened with
 * Enter, Space or Arrow Up). The wallpaper is two layers with the clock between them, so the
 * front folds run across the digits' feet. Parked out of sight above the screen once open, when a
 * strip along the top of the Home Screen takes its place: pulling that down brings the Lock Screen back.
 */
export function LockScreen() {
  const rootRef = useRef<HTMLDivElement>(null);
  const { phase, slideStyle, surfaceHandlers, pullHandlers, onTransitionEnd } =
    useLockGesture(rootRef);
  const now = useMinuteNow();

  // The strip stays mounted through a pull, since it holds the pointer; it is gone once locked.
  const pull =
    phase === "locked" || phase === "settling" ? null : (
      <button
        type="button"
        data-lock-pull=""
        className={styles.pull}
        aria-label="Lock the phone"
        style={{ height: PULL_HANDLE.height, zIndex: PULL_HANDLE.zIndex }}
        {...pullHandlers}
      />
    );

  // Open, it is parked above the screen and out of reach, not removed: see useLockGesture.
  const parked = phase === "open";

  const time = clockText(now);
  const date = now === null ? "" : formatLockDate(now);
  const { date: dateBox, hint, homeIndicator, quickActions } = LOCK;

  return (
    <>
      {pull}
      <div
        ref={rootRef}
        data-lock-screen=""
        data-phase={phase}
        inert={parked}
        aria-hidden={parked ? true : undefined}
        role="group"
        aria-label="Lock Screen"
        className={styles.lock}
        style={{ ...EDGE_VARS, ...slideStyle, zIndex: LOCK_Z_INDEX }}
        onTransitionEnd={onTransitionEnd}
      >
        {/* Behind the body: the body fades out over it while the sheet moves, and this shows the Home Screen. */}
        <span aria-hidden="true" data-lock-edge="" className={styles.edge} />
        <div className={styles.body}>
          <WallpaperBack className={styles.layer} />

          <span
            aria-hidden="true"
            className={styles.carrier}
            style={{
              left: STATUS.time.x,
              top: topForBaseline(STATUS.time.baseline, STATUS.time.fontSize, CARRIER_LINE_HEIGHT),
              fontSize: STATUS.time.fontSize,
              lineHeight: `${CARRIER_LINE_HEIGHT}px`,
            }}
          >
            {LOCK.carrier}
          </span>

          <p
            className={styles.date}
            style={{
              top: dateBox.top,
              fontSize: dateBox.fontSize,
              lineHeight: `${dateBox.lineHeight}px`,
            }}
          >
            {date}
          </p>
          <time className={styles.clock} dateTime={now === null ? undefined : now.toISOString()}>
            {time === "" ? null : (
              <>
                <span className={styles.clockText}>{time}</span>
                <LockClock text={time} />
              </>
            )}
          </time>

          <WallpaperFront className={styles.layer} />

          <QuickAction centerX={quickActions.leftX}>
            <FlashlightIcon />
          </QuickAction>
          <QuickAction centerX={quickActions.rightX}>
            <CameraIcon />
          </QuickAction>
          <span
            aria-hidden="true"
            className={styles.hint}
            style={{ top: hint.centerY - 8, fontSize: hint.fontSize }}
          >
            Swipe up to open
          </span>
        </div>
        <span
          aria-hidden="true"
          className={styles.homeIndicator}
          style={{
            width: homeIndicator.width,
            height: homeIndicator.height,
            bottom: homeIndicator.bottom,
            marginLeft: -homeIndicator.width / 2,
          }}
        />

        <button
          type="button"
          className={styles.surface}
          aria-label="Open the Home Screen"
          data-cursor-hover
          {...surfaceHandlers}
        />
      </div>
    </>
  );
}
