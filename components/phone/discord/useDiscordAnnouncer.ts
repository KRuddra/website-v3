"use client";

import { useEffect, useRef, useState } from "react";
import { announcementFor, joinAnnouncement } from "@/lib/discordAnnounce";
import type { DiscordPresence } from "@/types/discord";

/** Changes are collected for this long and sent as one message. */
const COALESCE_MS = 1500;
/** Song changes are announced at most this often; the last one wins. */
const SONG_MIN_GAP_MS = 15_000;
/** The message is cleared after this long. */
const CLEAR_MS = 6000;

interface Pending {
  status?: string;
  activity?: string;
  isSong: boolean;
}

type Timer = ReturnType<typeof setTimeout>;

/**
 * The text for the screen's polite live region. Announces a status change and a
 * new activity starting (see `announcementFor`), and nothing while `enabled` is
 * false, so the first response and a closing screen stay quiet. The message is
 * replaced, never appended.
 */
export function useDiscordAnnouncer(presence: DiscordPresence, name: string, enabled: boolean): string {
  const [message, setMessage] = useState("");
  const previous = useRef(presence);
  const pending = useRef<Pending | undefined>(undefined);
  const flushTimer = useRef<Timer | undefined>(undefined);
  const clearTimer = useRef<Timer | undefined>(undefined);
  const lastSongAt = useRef(Number.NEGATIVE_INFINITY);

  useEffect(() => {
    const before = previous.current;
    previous.current = presence;
    if (!enabled) {
      // A closing screen says nothing more.
      pending.current = undefined;
      clearTimeout(flushTimer.current);
      flushTimer.current = undefined;
      return;
    }
    const next = announcementFor(before, presence, name);
    if (!next) return;
    const held = pending.current;
    pending.current = {
      ...(next.status !== undefined ? { status: next.status } : held?.status !== undefined ? { status: held.status } : {}),
      ...(next.activity !== undefined
        ? { activity: next.activity }
        : held?.activity !== undefined
          ? { activity: held.activity }
          : {}),
      isSong: next.activity !== undefined ? next.isSong : (held?.isSong ?? false),
    };
    if (flushTimer.current === undefined) flushTimer.current = setTimeout(flush, COALESCE_MS);

    function flush(): void {
      flushTimer.current = undefined;
      const batch = pending.current;
      if (!batch) return;
      const now = Date.now();
      const wait = batch.isSong ? lastSongAt.current + SONG_MIN_GAP_MS - now : 0;
      const activityNow = batch.activity !== undefined && wait <= 0;
      if (activityNow && batch.isSong) lastSongAt.current = now;
      const text = joinAnnouncement([batch.status, activityNow ? batch.activity : undefined]);
      if (activityNow || batch.activity === undefined) {
        pending.current = undefined;
      } else {
        pending.current = { activity: batch.activity, isSong: batch.isSong };
        flushTimer.current = setTimeout(flush, wait);
      }
      if (text === "") return;
      setMessage(text);
      clearTimeout(clearTimer.current);
      clearTimer.current = setTimeout(() => setMessage(""), CLEAR_MS);
    }
  }, [presence, enabled, name]);

  // Nothing pending outlives the screen.
  useEffect(
    () => () => {
      clearTimeout(flushTimer.current);
      clearTimeout(clearTimer.current);
    },
    [],
  );

  return message;
}
