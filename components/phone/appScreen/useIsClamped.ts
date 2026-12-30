import { useLayoutEffect, useState } from "react";
import type { RefObject } from "react";

/**
 * True while the element's text is cut by a line clamp. Measured after layout
 * and again when web fonts finish loading, since a font swap changes the wrapping.
 */
export function useIsClamped(ref: RefObject<HTMLElement | null>, active: boolean): boolean {
  const [clamped, setClamped] = useState(false);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!active || !el) return;
    let cancelled = false;
    function measure(): void {
      if (cancelled || !el) return;
      setClamped(el.scrollHeight > el.clientHeight + 1);
    }
    measure();
    document.fonts?.ready.then(measure);
    return () => {
      cancelled = true;
    };
  }, [ref, active]);

  return active && clamped;
}
