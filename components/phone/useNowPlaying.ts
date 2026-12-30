"use client";

import { useEffect, useState } from "react";
import {
  INITIAL_NOW_PLAYING,
  POLL_INTERVAL_MS,
  REQUEST_TIMEOUT_MS,
  dropStale,
  nextFailureCount,
  nextNowPlaying,
  requestNowPlaying,
} from "@/lib/nowPlayingState";
import type { PollOutcome } from "@/lib/nowPlayingState";
import type { NowPlayingResponse } from "@/types/spotify";

/** One debug line in development for a failed poll; visitors see nothing. */
function reportFailure(outcome: PollOutcome): void {
  if (outcome.ok || process.env.NODE_ENV !== "development") return;
  console.debug(`[spotify] poll failed, keeping last value: ${outcome.reason}`);
}

/**
 * Live now-playing state. Starts as `unavailable` (the server-rendered value),
 * fetches on mount, polls while the tab is visible and fetches once when it
 * becomes visible again. A failed or malformed poll keeps the last good value,
 * until several fail in a row; then the widget shows "unavailable".
 */
export function useNowPlaying(): NowPlayingResponse {
  const [state, setState] = useState<NowPlayingResponse>(INITIAL_NOW_PLAYING);

  useEffect(() => {
    let active = true;
    let inFlight: AbortController | undefined;
    let timer: number | undefined;
    let failures = 0;

    async function poll(): Promise<void> {
      if (document.hidden || inFlight) return;
      const controller = new AbortController();
      inFlight = controller;
      const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
      try {
        const outcome = await requestNowPlaying(controller.signal);
        if (!active) return;
        reportFailure(outcome);
        failures = nextFailureCount(failures, outcome);
        const failedInARow = failures;
        setState((current) => dropStale(nextNowPlaying(current, outcome), failedInARow));
      } finally {
        window.clearTimeout(timeout);
        if (inFlight === controller) inFlight = undefined;
      }
    }

    function stopTimer(): void {
      window.clearInterval(timer);
      timer = undefined;
    }

    function startTimer(): void {
      stopTimer();
      timer = window.setInterval(() => void poll(), POLL_INTERVAL_MS);
    }

    function onVisibilityChange(): void {
      if (document.hidden) {
        stopTimer();
        return;
      }
      void poll();
      startTimer();
    }

    void poll();
    if (!document.hidden) startTimer();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      active = false;
      stopTimer();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      inFlight?.abort();
    };
  }, []);

  return state;
}
