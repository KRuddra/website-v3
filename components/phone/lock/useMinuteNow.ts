"use client";

import { useEffect, useState } from "react";
import { msToNextMinute } from "@/lib/statusClock";

/**
 * The current time, updated on each minute boundary and when the tab becomes visible again.
 * `null` on the server and the first client render, so nothing time-dependent is rendered
 * before hydration (no mismatch, no wrong time shown).
 */
export function useMinuteNow(): Date | null {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    let timer: number | undefined;

    function tick(): void {
      window.clearTimeout(timer);
      const current = new Date();
      setNow(current);
      timer = window.setTimeout(tick, msToNextMinute(current));
    }

    function onVisibilityChange(): void {
      if (document.visibilityState === "visible") tick();
    }

    tick();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  return now;
}
