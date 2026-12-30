/** Elements that grow the custom cursor dot: real links, buttons, and opted-in regions. */
export const CURSOR_HOVER_SELECTOR = "a, button, [data-cursor-hover]";

/** The part of an `Element` the predicate needs, so it can be tested with plain objects. */
export interface ClosestCapable {
  closest(selector: string): unknown;
}

function canQueryClosest(target: unknown): target is ClosestCapable {
  return (
    typeof target === "object" &&
    target !== null &&
    typeof (target as { closest?: unknown }).closest === "function"
  );
}

/**
 * True when the event target is, or sits inside, an element that should grow the dot.
 * Anything without a `closest` method (null, document, text nodes) is not a hover target.
 */
export function isCursorHoverTarget(target: unknown): boolean {
  if (!canQueryClosest(target)) return false;
  return target.closest(CURSOR_HOVER_SELECTOR) !== null;
}

/**
 * True when a `mouseout` is the pointer leaving the document altogether (off the window),
 * which is the one exit that no later `mouseover` reports. Then `relatedTarget` is null.
 */
export function isLeavingDocument(relatedTarget: unknown): boolean {
  return relatedTarget === null || relatedTarget === undefined;
}
