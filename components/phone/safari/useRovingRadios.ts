import { useRef } from "react";
import type { KeyboardEvent } from "react";

/** -1 or 1 for the arrow keys (left and up go back, right and down go on); 0 for any other key. */
export function arrowStep(key: string): -1 | 0 | 1 {
  if (key === "ArrowRight" || key === "ArrowDown") return 1;
  if (key === "ArrowLeft" || key === "ArrowUp") return -1;
  return 0;
}

/**
 * Arrow-key behaviour of a radio group of buttons: the arrows move to the next or previous value, select
 * it and focus it, wrapping at the ends. Nothing moves while `locked`.
 */
export function useRovingRadios<T>(values: readonly T[], current: T, onSelect: (value: T) => void, locked: boolean) {
  const refs = useRef(new Map<T, HTMLButtonElement>());

  function register(value: T): (el: HTMLButtonElement | null) => void {
    return (el) => {
      if (el) refs.current.set(value, el);
      else refs.current.delete(value);
    };
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>): void {
    const step = arrowStep(event.key);
    if (locked || step === 0) return;
    event.preventDefault();
    const index = values.indexOf(current);
    const next = values[(index + step + values.length) % values.length];
    if (next === undefined) return;
    onSelect(next);
    refs.current.get(next)?.focus();
  }

  return { register, onKeyDown };
}
