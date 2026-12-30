"use client";

import { useEffect, useState } from "react";
import { CLOCK_PLACEHOLDER, formatTorontoTime, TorontoClockError } from "@/lib/torontoClock";
import styles from "./phoneChrome.module.css";

const TICK_MS = 1000;

/**
 * Live Toronto time in the sidebar.
 *
 * The first render (server and client) is an invisible "00:00:00" of the same width, so there
 * is no hydration mismatch and no wrong time is ever visible; after mount the real time takes
 * its place and ticks every second. Hidden from assistive tech until real, and never a live
 * region, so the ticks are not announced.
 */
export function SidebarClock() {
  const [text, setText] = useState<string | null>(null);

  useEffect(() => {
    function tick(): void {
      try {
        setText(formatTorontoTime(new Date()));
      } catch (error) {
        // An engine without the time zone leaves the clock hidden; anything else is a real bug.
        if (!(error instanceof TorontoClockError)) throw error;
        console.error(error);
      }
    }

    tick();
    const timer = window.setInterval(tick, TICK_MS);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <time
      className={text === null ? `${styles.clock} ${styles.clockPending}` : styles.clock}
      dateTime={text ?? undefined}
      aria-hidden={text === null ? true : undefined}
    >
      {text ?? CLOCK_PLACEHOLDER}
    </time>
  );
}
