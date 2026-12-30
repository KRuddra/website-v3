/** How much longer a label shown at `shownAt` must stay up to have been visible `minMs` in total. */
export function remainingHoldMs(shownAt: number, now: number, minMs: number): number {
  return Math.max(0, shownAt + minMs - now);
}

/** How long "Posting…" stays up once the post is over: the minimum applies only to a success. */
export function postingHoldMs(succeeded: boolean, shownAt: number, now: number, minMs: number): number {
  return succeeded ? remainingHoldMs(shownAt, now, minMs) : 0;
}
