"use client";

import { useEffect, useRef, useState } from "react";
import { DISCORD_USER_ID } from "@/lib/discordProfile";
import {
  REQUEST_TIMEOUT_MS,
  UNKNOWN_PRESENCE,
  dropStale,
  nextPresence,
  requestPresence,
} from "@/lib/discordState";
import type { DiscordPresence } from "@/types/discord";
import { report, startPresenceSession } from "./discordSession";

/**
 * Live Discord presence for the profile screen. Starts `unknown` (nothing claimed).
 * When `prefetch` turns true (the Social folder opened) it fetches once, so the common
 * case is "already known when tapped"; visitors who never open the folder make no
 * request. A prefetch answer is only applied while still `unknown`, so it can never
 * overwrite newer socket data. While `live` is true (the screen is open) it stays
 * current over the websocket, falling back to polling. A failed or malformed update
 * keeps the last good value until several fail in a row; then it goes back to `unknown`.
 */
export function useDiscordPresence(live: boolean, prefetch: boolean): DiscordPresence {
  const [presence, setPresence] = useState<DiscordPresence>(UNKNOWN_PRESENCE);
  const presenceRef = useRef(presence);
  // Read by effects that must not re-run on every presence change.
  useEffect(() => {
    presenceRef.current = presence;
  }, [presence]);

  useEffect(() => {
    if (!prefetch || presenceRef.current.status !== "unknown") return;
    let active = true;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    void requestPresence(DISCORD_USER_ID, controller.signal).then((outcome) => {
      window.clearTimeout(timeout);
      if (!active) return;
      if (!outcome.ok) report(`prefetch failed: ${outcome.reason}`);
      setPresence((current) => (current.status === "unknown" ? nextPresence(current, outcome) : current));
    });
    return () => {
      active = false;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [prefetch]);

  useEffect(() => {
    if (!live) return;
    return startPresenceSession({
      userId: DISCORD_USER_ID,
      hasValue: () => presenceRef.current.status !== "unknown",
      onOutcome: (outcome, failedInARow) =>
        setPresence((current) => dropStale(nextPresence(current, outcome), failedInARow)),
    });
  }, [live]);

  return presence;
}
