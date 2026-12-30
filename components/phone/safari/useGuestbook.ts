"use client";

import { useCallback, useEffect, useReducer, useRef } from "react";
import { buildDraft, guestbookReducer, INITIAL_GUESTBOOK_STATE } from "@/lib/guestbookState";
import { createRemoteGuestbook } from "@/lib/guestbookRemote";
import { parseList, parsePostResult } from "@/lib/guestbookParse";
import type { GuestbookAction, GuestbookClient, GuestbookState } from "@/types/guestbook";

/** The default client: the site's own /api/guestbook. */
const remoteClient: GuestbookClient = createRemoteGuestbook();

export interface Guestbook {
  state: GuestbookState;
  dispatch: (action: GuestbookAction) => void;
  /** Post the active mode's draft. Does nothing when there is nothing to post or one is in flight. */
  submit: () => void;
  reload: () => void;
}

/**
 * Guestbook state and its client calls. The list loads the first time `open` is true; a result that
 * arrives after unmount is dropped. Whatever the client returns is parsed first: invalid entries are
 * dropped and an invalid posted entry is a failed post. Every client failure becomes a "failed" result or a load error.
 */
export function useGuestbook(open: boolean, client: GuestbookClient = remoteClient): Guestbook {
  const [state, dispatch] = useReducer(guestbookReducer, INITIAL_GUESTBOOK_STATE);
  const mounted = useRef(true);
  const loadStarted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const load = useCallback(async (): Promise<void> => {
    try {
      const { entries, total } = parseList(await client.list());
      if (mounted.current) dispatch({ type: "loaded", entries, total });
    } catch {
      // The screen shows "The guestbook didn't load." with a retry; there is no other consumer.
      if (mounted.current) dispatch({ type: "loadFailed" });
    }
  }, [client]);

  useEffect(() => {
    if (!open || loadStarted.current) return;
    loadStarted.current = true;
    void load();
  }, [open, load]);

  const reload = useCallback((): void => {
    dispatch({ type: "retryLoad" });
    void load();
  }, [load]);

  async function post(draft: NonNullable<ReturnType<typeof buildDraft>>): Promise<void> {
    try {
      const result = parsePostResult(await client.post(draft));
      if (mounted.current) dispatch({ type: "postResolved", result });
    } catch {
      // A client that throws instead of returning a result is treated as a failed post.
      if (mounted.current) dispatch({ type: "postResolved", result: { status: "failed" } });
    }
  }

  function submit(): void {
    const draft = buildDraft(state);
    if (!draft) return;
    dispatch({ type: "postStarted" });
    void post(draft);
  }

  return { state, dispatch, submit, reload };
}
