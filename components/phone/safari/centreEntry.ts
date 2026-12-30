/** The parts of an element `centreEntry` reads: a real HTMLElement satisfies it, and so does a plain object in tests. */
export interface CentrableEntry {
  offsetTop: number;
  offsetHeight: number;
  offsetParent: { clientHeight: number; scrollTo(options: { top: number; behavior: "auto" }): void } | null;
  focus(options: { preventScroll: boolean }): void;
}

/** Scroll position that puts an element at the vertical centre of its scroller, never above the top. */
export function centredScrollTop(offsetTop: number, height: number, viewportHeight: number): number {
  return Math.max(0, Math.round(offsetTop + height / 2 - viewportHeight / 2));
}

/**
 * Jump (no smooth scroll: this is a change of view) so the entry sits in the middle of the page, then
 * focus it without letting the browser scroll again. The page is the entry's offset parent.
 */
export function centreEntry(entry: CentrableEntry): void {
  const scroller = entry.offsetParent;
  scroller?.scrollTo({ top: centredScrollTop(entry.offsetTop, entry.offsetHeight, scroller.clientHeight), behavior: "auto" });
  entry.focus({ preventScroll: true });
}
