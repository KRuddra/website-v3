"use client";

import { useEffect, useState } from "react";
import {
  INITIAL_VIEW,
  REQUEST_TIMEOUT_MS,
  dropStale,
  msUntilRefresh,
  nextFailureCount,
  nextWeather,
  refreshIntervalMs,
  requestWeather,
  settleView,
} from "@/lib/weatherState";
import type { WeatherOutcome, WeatherView } from "@/lib/weatherState";

/** One debug line in development for a refresh that gave no live weather; visitors see nothing. */
function reportFailure(outcome: WeatherOutcome): void {
  if (process.env.NODE_ENV !== "development") return;
  if (!outcome.ok) console.debug(`[weather] refresh failed, keeping last value: ${outcome.reason}`);
}

/**
 * Live weather. Starts as `unavailable` and not yet settled (the server-rendered value),
 * fetches on mount, then refreshes every `REFRESH_INTERVAL_MS` while the tab is visible
 * (sooner while no live weather has been shown, see `refreshIntervalMs`). A tab
 * that was hidden past the interval refreshes as soon as it is visible again. A
 * failed or malformed refresh keeps the last good value, until several in a row
 * give no live weather; then the widget falls back to the placeholder.
 */
export function useWeather(): WeatherView {
  const [state, setState] = useState<WeatherView>(INITIAL_VIEW);

  useEffect(() => {
    let active = true;
    let inFlight: AbortController | undefined;
    let timer: number | undefined;
    let lastStartedAt: number | undefined;
    let failures = 0;
    let view = INITIAL_VIEW;
    let intervalMs = refreshIntervalMs(false, 0);

    async function refresh(): Promise<void> {
      if (document.hidden || inFlight) return;
      const controller = new AbortController();
      inFlight = controller;
      lastStartedAt = Date.now();
      const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
      try {
        const outcome = await requestWeather(controller.signal);
        if (!active) return;
        reportFailure(outcome);
        failures = nextFailureCount(failures, outcome);
        const response = dropStale(nextWeather(view.response, outcome), failures);
        view = settleView(view, response);
        intervalMs = refreshIntervalMs(response.status === "live", failures);
        setState(view);
      } finally {
        window.clearTimeout(timeout);
        if (inFlight === controller) inFlight = undefined;
      }
    }

    function stopTimer(): void {
      window.clearTimeout(timer);
      timer = undefined;
    }

    /** Arms one timer for the next refresh; nothing is scheduled while the tab is hidden. */
    function schedule(): void {
      stopTimer();
      if (!active || document.hidden) return;
      timer = window.setTimeout(() => {
        timer = undefined;
        void refresh().finally(schedule);
      }, msUntilRefresh(lastStartedAt, Date.now(), intervalMs));
    }

    function onVisibilityChange(): void {
      if (document.hidden) {
        stopTimer();
        return;
      }
      // Due now if hidden past the interval, otherwise still on the old schedule.
      if (!inFlight) schedule();
    }

    schedule();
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
