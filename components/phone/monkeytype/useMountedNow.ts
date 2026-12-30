"use client";

import { useEffect, useState } from "react";

const REFRESH_MS = 60_000;

/**
 * The current time, known only after mount: null on the server and during the first client
 * render, so the markup of both is identical and cannot mismatch on hydration. Refreshed once
 * a minute, which is as fine as "5 minutes ago" needs.
 */
export function useMountedNow(): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = window.setTimeout(tick, 0);
    const interval = window.setInterval(tick, REFRESH_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(interval);
    };
  }, []);
  return now;
}
