"use client";

import { useEffect, useState } from "react";
import { msToNextMinute, nextClock, readClock } from "@/lib/statusClock";
import type { ClockValue } from "@/lib/statusClock";
import { STATUS, topForBaseline } from "@/lib/phoneLayout";
import styles from "./phone.module.css";

const LINE_HEIGHT = 14;

/**
 * Visitor's local time plus the focus moon, in one baseline-aligned row so the
 * moon follows the text when it grows from 4 to 5 characters.
 *
 * The first render (server and client) is a hidden "9:41", so there is no
 * hydration mismatch and no wrong time is ever visible; after mount the real
 * time replaces it while both elements are still invisible-to-visible in the
 * same frame. The parent status bar is `aria-hidden`, and nothing here is a
 * live region, so the minute tick is never announced.
 */
export function StatusClock() {
  const [clock, setClock] = useState<ClockValue | null>(null);

  useEffect(() => {
    let active = true;
    let timer: number | undefined;

    function tick(): void {
      if (!active) return;
      window.clearTimeout(timer);
      const now = new Date();
      // A failed read leaves the clock hidden; an unchanged value skips the render.
      const next = readClock(now);
      setClock((current) => nextClock(current, next));
      timer = window.setTimeout(tick, msToNextMinute(now));
    }

    function onVisibilityChange(): void {
      if (!document.hidden) tick();
    }

    tick();
    document.addEventListener("visibilitychange", onVisibilityChange);
    // The clock, time zone or language may have changed while the page was in the background.
    window.addEventListener("focus", tick);
    window.addEventListener("pageshow", tick);
    window.addEventListener("languagechange", tick);
    return () => {
      active = false;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("focus", tick);
      window.removeEventListener("pageshow", tick);
      window.removeEventListener("languagechange", tick);
    };
  }, []);

  const { x, baseline, fontSize, weight, letterSpacing } = STATUS.time;
  const opacity = clock ? 1 : 0;
  return (
    <div
      data-status-clock=""
      className={`${styles.screenText} ${styles.statusText}`}
      style={{
        display: "inline-flex",
        alignItems: "baseline",
        left: x,
        top: topForBaseline(baseline, fontSize, LINE_HEIGHT),
        fontSize,
        fontWeight: weight,
        letterSpacing,
        lineHeight: `${LINE_HEIGHT}px`,
      }}
    >
      <time
        dateTime={clock?.dateTime}
        style={{
          maxWidth: STATUS.timeMaxWidth,
          overflow: "hidden",
          textOverflow: "clip",
          fontVariantNumeric: "tabular-nums",
          fontFeatureSettings: '"tnum"',
          opacity,
          transition: "none",
        }}
      >
        {clock?.text ?? STATUS.timePlaceholder}
      </time>
      <svg
        viewBox="3 3 18.4 18.4"
        style={{
          flex: "none",
          marginLeft: STATUS.moonGap,
          width: STATUS.moon.size,
          height: STATUS.moon.size,
          transform: `translateY(${STATUS.moon.baselineDrop}px)`,
          opacity,
          transition: "none",
        }}
      >
        <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" style={{ fill: "var(--status-ink, #fff)" }} />
      </svg>
    </div>
  );
}
