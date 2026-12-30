"use client";

import { useEffect, useState } from "react";

const TICK_MS = 1000;

/**
 * Current time in ms, refreshed once a second, but only while `enabled` and the
 * tab is visible. The one timer behind every ticking value on the screen.
 */
export function useNow(enabled: boolean): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!enabled) return;
    let timer: number | undefined;
    const tick = () => setNow(Date.now());
    function stop(): void {
      window.clearInterval(timer);
      timer = undefined;
    }
    function start(): void {
      stop();
      tick();
      timer = window.setInterval(tick, TICK_MS);
    }
    function onVisibilityChange(): void {
      if (document.hidden) stop();
      else start();
    }
    if (!document.hidden) start();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [enabled]);

  return now;
}
