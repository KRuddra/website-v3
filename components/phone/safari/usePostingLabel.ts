"use client";

import { useEffect, useRef, useState } from "react";
import { POSTING_LABEL_DELAY_MS, POSTING_LABEL_MIN_MS } from "@/lib/guestbookLimits";
import { postingHoldMs } from "@/lib/guestbookTiming";

/**
 * True while "Posting…" should show: only after the post has taken 300ms, and then for at least 500ms,
 * so a fast post never flashes the label. The hold applies only after a success: a failed post drops the
 * label at once, since the button is clickable again.
 */
export function usePostingLabel(pending: boolean, succeeded: boolean): boolean {
  const [show, setShow] = useState(false);
  const showing = useRef(false);
  const shownAt = useRef(0);

  useEffect(() => {
    if (pending) {
      const timer = window.setTimeout(() => {
        shownAt.current = Date.now();
        showing.current = true;
        setShow(true);
      }, POSTING_LABEL_DELAY_MS);
      return () => window.clearTimeout(timer);
    }
    if (!showing.current) return;
    const timer = window.setTimeout(() => {
      showing.current = false;
      setShow(false);
    }, postingHoldMs(succeeded, shownAt.current, Date.now(), POSTING_LABEL_MIN_MS));
    return () => window.clearTimeout(timer);
  }, [pending, succeeded]);

  return show;
}
