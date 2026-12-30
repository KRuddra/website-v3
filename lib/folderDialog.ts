/**
 * Pure helpers for the Social folder dialog, kept out of the component so they
 * can be unit tested.
 */

/**
 * Where Tab should be forced to, or -1 to leave it to the browser. `current` is the
 * focused item's index, -1 when focus is outside the dialog, or a half step
 * (`itemsBefore - 0.5`) when focus sits on a non-item inside the dialog such as a
 * tabIndex=-1 paragraph, so native Tab order carries on from it. Only the ends are
 * intercepted: Tab past the last item wraps to the first, Shift+Tab before the first
 * wraps to the last, and focus outside the dialog is pulled in.
 */
export function tabWrapTarget(current: number, count: number, shiftKey: boolean): number {
  if (count <= 0) return -1;
  if (current === -1) return shiftKey ? count - 1 : 0;
  if (shiftKey) return current <= 0 ? count - 1 : -1;
  return current >= count - 1 ? 0 : -1;
}

/** True when the element can take focus now: not inside an `inert` subtree and not hidden. */
export function isTabbable(el: HTMLElement): boolean {
  if (el.closest("[inert]")) return false;
  if (typeof el.checkVisibility === "function") return el.checkVisibility({ visibilityProperty: true });
  return true;
}

/** Focus position for `trapTab`: item index, -1 outside `root`, else a half step between items. */
function focusPosition(active: Element | null, root: HTMLElement, items: HTMLElement[]): number {
  const index = items.findIndex((el) => el === active);
  if (index >= 0) return index;
  if (!active || !root.contains(active)) return -1;
  const before = items.filter((el) => active.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_PRECEDING).length;
  return before - 0.5;
}

/**
 * Keep Tab inside `root`'s focusable items (those matching `selector`, minus any
 * `exclude` rejects, inert or hidden ones), wrapping at both ends. Only the ends are
 * intercepted; everywhere else the browser's own Tab moves focus.
 */
export function trapTab(
  event: KeyboardEvent,
  root: HTMLElement | null,
  selector: string,
  exclude?: (el: HTMLElement) => boolean,
): void {
  if (!root) return;
  const items = Array.from(root.querySelectorAll<HTMLElement>(selector)).filter((el) => isTabbable(el) && !exclude?.(el));
  const target = tabWrapTarget(focusPosition(document.activeElement, root, items), items.length, event.shiftKey);
  if (items.length === 0) {
    event.preventDefault();
    root.focus();
    return;
  }
  if (target < 0) return;
  event.preventDefault();
  items[target]?.focus();
}

/** Keys that close the dialog. */
export function isDismissKey(key: string): boolean {
  return key === "Escape" || key === "Esc";
}

/** True for links that leave the site and so open in a new tab. */
export function isExternalHref(href: string): boolean {
  return /^https?:\/\//i.test(href);
}

/**
 * True while an input method (e.g. Japanese or Chinese) is composing text. Keys pressed
 * then belong to the IME: Escape cancels its candidate and must not close a dialog.
 * 229 is the key code browsers report for keys the IME handled.
 */
export function isComposingKey(event: { isComposing?: boolean; keyCode?: number }): boolean {
  return event.isComposing === true || event.keyCode === 229;
}
