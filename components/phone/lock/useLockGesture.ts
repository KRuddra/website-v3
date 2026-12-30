"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent, MouseEvent, PointerEvent, RefObject, TransitionEvent } from "react";
import {
  LAND_EASING,
  SLIDE,
  SLIDE_EASING,
  TAP_SLOP,
  WHEEL_IDLE,
  WHEEL_MOMENTUM,
  dragOffset,
  isWheelTail,
  edgeGlass,
  lockDuration,
  openDuration,
  pullOffset,
  shouldLock,
  shouldOpen,
  wheelLetGo,
  wheelOffset,
  wheelReachedEnd,
} from "@/lib/lockScreen";
import { SCREEN } from "@/lib/phoneLayout";

export type LockPhase = "locked" | "dragging" | "settling" | "opening" | "open";

interface Drag {
  pointerId: number;
  startY: number;
  lastY: number;
  lastTime: number;
  /** px per ms in screen px; negative is up. */
  velocity: number;
  moved: boolean;
  /** Screen px per CSS px on the page: the phone can be drawn scaled. */
  scale: number;
  /** "open": a swipe on the Lock Screen. "lock": a pull down from the top of the Home Screen. */
  kind: "open" | "lock";
}

/** A two-finger scroll in progress: up on the Lock Screen to open, or down on the Home Screen to lock. */
interface WheelScroll {
  kind: "open" | "lock";
  offset: number;
  lastTime: number;
  /** px per ms in screen px; negative is up. */
  velocity: number;
  /** The fastest it has moved the way it is going, px per ms: a flick is judged by this. */
  peak: number;
  timer: number;
  /** Sizes (px) of the latest events, oldest first, and the biggest so far: momentum shows in them. */
  sizes: number[];
  biggest: number;
}

/** The last event of a scroll already decided: what follows it soon after is its momentum. */
interface WheelTail {
  deltaY: number;
  time: number;
}

/** Screen px per CSS px on the page, from the Lock Screen's own box: the phone can be drawn scaled. */
function screenScale(root: HTMLElement): number {
  const height = root.getBoundingClientRect().height;
  return height > 0 ? height / SCREEN.height : 1;
}

type ButtonHandlers = {
  onPointerDown: (event: PointerEvent<HTMLButtonElement>) => void;
  onPointerMove: (event: PointerEvent<HTMLButtonElement>) => void;
  onPointerUp: (event: PointerEvent<HTMLButtonElement>) => void;
  onPointerCancel: (event: PointerEvent<HTMLButtonElement>) => void;
  onLostPointerCapture: (event: PointerEvent<HTMLButtonElement>) => void;
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
};

export interface LockGesture {
  phase: LockPhase;
  slideStyle: CSSProperties;
  surfaceHandlers: ButtonHandlers & { onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void };
  /** For the strip at the top of the Home Screen that pulls the Lock Screen back down. */
  pullHandlers: ButtonHandlers;
  onTransitionEnd: (event: TransitionEvent<HTMLDivElement>) => void;
}

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Whether every scrolling box around `element` (the page included) is scrolled to its top. */
function pageAtTop(element: HTMLElement): boolean {
  for (let node = element.parentElement; node; node = node.parentElement) {
    if (node.scrollTop > 0) return false;
  }
  return (document.scrollingElement?.scrollTop ?? 0) <= 0;
}

/** Where focus goes once the Lock Screen is gone: the first control on the Home Screen. */
function focusHomeScreen(screen: HTMLElement | null): void {
  screen?.querySelector<HTMLElement>("button:not([disabled]):not([data-lock-pull]), a[href]")?.focus({ preventScroll: true });
}

function startDrag(event: PointerEvent<HTMLButtonElement>, kind: Drag["kind"]): Drag {
  // The control is as tall as the screen or a known part of it; the screen's own box gives the scale.
  const screen = event.currentTarget.closest("[data-lock-screen]")?.parentElement ?? event.currentTarget.parentElement;
  const height = screen?.getBoundingClientRect().height ?? 0;
  event.currentTarget.setPointerCapture(event.pointerId);
  return {
    pointerId: event.pointerId,
    startY: event.clientY,
    lastY: event.clientY,
    lastTime: event.timeStamp,
    velocity: 0,
    moved: false,
    scale: height > 0 ? height / SCREEN.height : 1,
    kind,
  };
}

/** A mouse that is moving with no button down: its release was missed, so the drag is over. */
function wasReleased(event: PointerEvent<HTMLButtonElement>): boolean {
  return event.pointerType === "mouse" && event.buttons === 0;
}

/** Updates the drag's speed and returns how far (screen px) the pointer is from where it went down. */
function trackDrag(current: Drag, event: PointerEvent<HTMLButtonElement>): number {
  const elapsed = event.timeStamp - current.lastTime;
  if (elapsed > 0) current.velocity = (event.clientY - current.lastY) / current.scale / elapsed;
  current.lastY = event.clientY;
  current.lastTime = event.timeStamp;
  return (event.clientY - current.startY) / current.scale;
}

/**
 * Swipe up (or tap, click, Enter, Space, Arrow Up) to open. Up follows the pointer 1:1, a drag
 * down gives a little and springs back, and letting go far enough up or fast enough finishes the
 * slide from wherever it is. Tabbing past the Lock Screen into the Home Screen opens it too, so a
 * keyboard never lands on controls hidden behind it. Once open, a pull down from the top of the
 * Home Screen brings it back the same way, and a keyboard click on that strip locks at once.
 */
export function useLockGesture(rootRef: RefObject<HTMLDivElement | null>): LockGesture {
  const [phase, setPhase] = useState<LockPhase>("locked");
  const [offset, setOffset] = useState(0);
  const [duration, setDuration] = useState(0);
  const drag = useRef<Drag | null>(null);
  const wheel = useRef<WheelScroll | null>(null);
  const wheelTail = useRef<WheelTail | null>(null);
  // Set when a press was handled on pointerup, so the click that follows doesn't open twice.
  const pointerHandled = useRef(false);
  const screenRef = useRef<HTMLElement | null>(null);
  const restoreFocus = useRef(false);
  // Set when the keyboard locked the phone, so focus moves onto the Lock Screen with it.
  const focusLock = useRef(false);

  // Open, the Lock Screen stays in the page, parked above the screen, so a pull down has nothing to build.
  const finish = useCallback(() => {
    setOffset(-SCREEN.height);
    setPhase("open");
  }, []);

  const open = useCallback(
    (fromOffset: number, velocity: number, viaKeyboard = false) => {
      // Only a keyboard needs focus carried over; after a pointer it would draw a stray focus ring.
      restoreFocus.current = viaKeyboard;
      if (prefersReducedMotion()) {
        finish();
        return;
      }
      setDuration(openDuration(fromOffset, velocity));
      setOffset(-SCREEN.height);
      setPhase("opening");
    },
    [finish],
  );

  const settle = useCallback((fromOffset: number) => {
    setOffset(0);
    // Nothing will animate (already at rest, or reduced motion), so no transitionend will come.
    if (fromOffset === 0 || prefersReducedMotion()) {
      setPhase("locked");
      return;
    }
    setDuration(SLIDE.settle);
    setPhase("settling");
  }, []);

  const lock = useCallback((fromOffset: number, velocity: number) => {
    setOffset(0);
    if (fromOffset === 0 || prefersReducedMotion()) {
      setPhase("locked");
      return;
    }
    setDuration(lockDuration(fromOffset, velocity));
    setPhase("settling");
  }, []);

  useEffect(() => {
    if (phase !== "locked" || !focusLock.current) return;
    focusLock.current = false;
    rootRef.current?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
  }, [phase, rootRef]);

  // The parent is the phone screen: remembered so focus can move there after this unmounts.
  useEffect(() => {
    screenRef.current = rootRef.current?.parentElement ?? null;
  }, [rootRef]);

  useEffect(() => {
    const screen = screenRef.current;
    if (!screen || phase === "open") return;
    function onFocusIn(event: FocusEvent): void {
      const target = event.target;
      // A pull down in progress keeps focus on its strip, outside the Lock Screen: not a reason to open.
      if (drag.current?.kind === "lock") return;
      if (target instanceof Node && !rootRef.current?.contains(target)) finish();
    }
    screen.addEventListener("focusin", onFocusIn);
    return () => screen.removeEventListener("focusin", onFocusIn);
  }, [phase, finish, rootRef]);

  useEffect(() => {
    if (phase !== "open" || !restoreFocus.current) return;
    restoreFocus.current = false;
    focusHomeScreen(screenRef.current);
  }, [phase]);

  // transitionend can be skipped (tab hidden mid-slide, or nothing left to move): end the slide
  // anyway just after its time is up, so it is never left half way.
  useEffect(() => {
    if (phase !== "opening" && phase !== "settling") return;
    const end = phase === "opening" ? finish : () => setPhase("locked");
    const timer = window.setTimeout(end, duration + 120);
    return () => window.clearTimeout(timer);
  }, [phase, duration, finish]);

  // Two fingers on a trackpad (or a wheel) work like a swipe: up on the Lock Screen carries it up,
  // and down on the Home Screen pulls it back down over it. Letting go decides as a swipe does,
  // by distance or by speed, so a quick flick is enough. Listened for on the phone's screen, since
  // once open the Lock Screen is parked above it. A native listener, since React's wheel listeners
  // are passive and can't stop the page scrolling.
  useEffect(() => {
    const screen = rootRef.current?.parentElement;
    if (!screen) return;

    function release(): void {
      const current = wheel.current;
      if (!current) return;
      window.clearTimeout(current.timer);
      wheel.current = null;
      // Released after a pause by definition (no event came for a while): judge the flick by its
      // fastest moment, so a quick short flick counts and a slow scroll that stopped does not.
      const velocity = current.peak;
      if (current.kind === "open") {
        if (shouldOpen(current.offset, velocity)) open(current.offset, velocity);
        else settle(current.offset);
        return;
      }
      if (shouldLock(current.offset, velocity)) lock(current.offset, velocity);
      else if (current.offset <= -SCREEN.height) finish();
      else open(current.offset, velocity);
    }

    /** Which scroll this event may start, or null when it belongs to the page or an open app. */
    function startable(event: WheelEvent): WheelScroll["kind"] | null {
      if (phase === "locked" && event.deltaY > 0) return "open";
      if (phase !== "open" || event.deltaY >= 0) return null;
      // Inside an open app or folder, a scroll is that app's.
      if (event.target instanceof Element && event.target.closest("[aria-modal]")) return null;
      // With the page scrolled down, a scroll up is the page's way back up, not a pull.
      return pageAtTop(screen as HTMLElement) ? "lock" : null;
    }

    /** Swallows what is left of a scroll that was already decided; true if this event was part of it. */
    function swallowTail(event: WheelEvent, now: number): boolean {
      const tail = wheelTail.current;
      if (tail === null || wheel.current !== null) return false;
      if (!isWheelTail(tail.deltaY, event.deltaY, now - tail.time)) {
        wheelTail.current = null;
        return false;
      }
      event.preventDefault();
      wheelTail.current = { deltaY: event.deltaY, time: now };
      return true;
    }

    /** Decides the scroll now, and marks what follows it as its momentum. */
    function decide(event: WheelEvent, now: number, commit: () => void): void {
      wheelTail.current = { deltaY: event.deltaY, time: now };
      commit();
    }

    function onWheel(event: WheelEvent): void {
      // Pinch-zoom arrives as a wheel with ctrl held; sideways scrolls are not for this.
      if (event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      const now = performance.now();
      if (swallowTail(event, now)) return;
      const current = wheel.current;
      // A slide is finishing: swallow the trackpad's momentum so the page doesn't take it.
      if (current === null && (phase === "opening" || phase === "settling")) {
        event.preventDefault();
        return;
      }
      if (drag.current) return;
      const kind = current?.kind ?? startable(event);
      if (kind === null) return;
      event.preventDefault();

      const from = current?.offset ?? (kind === "open" ? 0 : -SCREEN.height);
      const next = wheelOffset(from, event.deltaY / screenScale(screen as HTMLElement), event.deltaMode);
      const elapsed = current ? now - current.lastTime : 0;
      const velocity = elapsed > 0 ? (next - from) / elapsed : (current?.velocity ?? 0);
      if (current) window.clearTimeout(current.timer);

      // All the way: no need to wait for the fingers to lift. Short of that it follows them.
      if (wheelReachedEnd(kind, next)) {
        wheel.current = null;
        decide(event, now, () => (kind === "open" ? open(next, velocity) : lock(next, velocity)));
        return;
      }
      const toward = kind === "open" ? Math.min(0, velocity) : Math.max(0, velocity);
      const peak = Math.abs(toward) > Math.abs(current?.peak ?? 0) ? toward : (current?.peak ?? 0);
      const size = Math.abs(event.deltaY);
      const sizes = [...(current?.sizes ?? []), size].slice(-(WHEEL_MOMENTUM.falling + 1));
      const biggest = Math.max(current?.biggest ?? 0, size);
      wheel.current = {
        kind,
        offset: next,
        lastTime: now,
        velocity,
        peak,
        sizes,
        biggest,
        timer: window.setTimeout(release, WHEEL_IDLE),
      };
      // The fingers have lifted and this is momentum: decide now, from where it is, not where the
      // momentum would carry it a second later.
      if (wheelLetGo(sizes, biggest)) {
        decide(event, now, release);
        return;
      }
      setPhase("dragging");
      setOffset(next);
    }

    screen.addEventListener("wheel", onWheel, { passive: false });
    return () => screen.removeEventListener("wheel", onWheel);
  }, [phase, open, settle, lock, finish, rootRef]);

  useEffect(() => () => window.clearTimeout(wheel.current?.timer), []);

  function onPointerDown(event: PointerEvent<HTMLButtonElement>): void {
    if (wheel.current) return;
    if (event.button !== 0 || (phase !== "locked" && phase !== "settling")) return;
    pointerHandled.current = false;
    drag.current = startDrag(event, "open");
  }

  function onPointerMove(event: PointerEvent<HTMLButtonElement>): void {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId || current.kind !== "open") return;
    if (wasReleased(event)) {
      endSwipe(event);
      return;
    }
    const dy = trackDrag(current, event);
    if (!current.moved && Math.abs(dy) < TAP_SLOP) return;
    current.moved = true;
    setPhase("dragging");
    setOffset(dragOffset(dy));
  }

  function onPointerUp(event: PointerEvent<HTMLButtonElement>): void {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId || current.kind !== "open") return;
    drag.current = null;
    pointerHandled.current = true;
    // A press that never moved is a tap: open from rest.
    if (!current.moved) {
      open(0, 0);
      return;
    }
    // Worked out here, from where it was let go: the last render may be a move behind.
    const end = dragOffset((event.clientY - current.startY) / current.scale);
    // A pause before letting go is not a flick.
    const velocity = event.timeStamp - current.lastTime > 80 ? 0 : current.velocity;
    if (shouldOpen(end, velocity)) open(end, velocity);
    else settle(end);
  }

  // The press ended without a pointerup (cancelled, capture lost, or the release was missed):
  // decide from where the pointer was last seen, never as a tap.
  function endSwipe(event: PointerEvent<HTMLButtonElement>): void {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId || current.kind !== "open") return;
    drag.current = null;
    if (!current.moved) return;
    const end = dragOffset((current.lastY - current.startY) / current.scale);
    if (shouldOpen(end, 0)) open(end, 0);
    else settle(end);
  }

  function onPullDown(event: PointerEvent<HTMLButtonElement>): void {
    if (event.button !== 0 || phase !== "open") return;
    pointerHandled.current = false;
    drag.current = startDrag(event, "lock");
  }

  function onPullMove(event: PointerEvent<HTMLButtonElement>): void {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId || current.kind !== "lock") return;
    if (wasReleased(event)) {
      endPull(event, true);
      return;
    }
    const dy = trackDrag(current, event);
    // Only a move down starts it: a tap or a sideways wobble on the status bar does nothing.
    if (!current.moved && dy < TAP_SLOP) return;
    current.moved = true;
    setPhase("dragging");
    setOffset(pullOffset(dy));
  }

  function endPull(event: PointerEvent<HTMLButtonElement>, cancelled: boolean): void {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId || current.kind !== "lock") return;
    drag.current = null;
    pointerHandled.current = true;
    if (!current.moved) return;
    // Without a pointerup, the last place the pointer was seen is where it was let go.
    const endY = cancelled ? current.lastY : event.clientY;
    const end = pullOffset((endY - current.startY) / current.scale);
    const velocity = cancelled || event.timeStamp - current.lastTime > 80 ? 0 : current.velocity;
    if (shouldLock(end, velocity)) lock(end, velocity);
    else if (end <= -SCREEN.height) finish();
    else open(end, velocity);
  }

  // A pointer press on the strip is only ever the start of a pull; a click without one is a
  // keyboard or a screen reader, which locks at once.
  function onPullClick(event: MouseEvent<HTMLButtonElement>): void {
    const handled = pointerHandled.current;
    pointerHandled.current = false;
    if (handled || event.detail > 0 || phase !== "open") return;
    focusLock.current = true;
    lock(0, 0);
  }

  // A press already handled on pointerup ends here; any other click (keyboard, or a screen
  // reader that clicks without pointer events) opens.
  function onClick(event: MouseEvent<HTMLButtonElement>): void {
    const handled = pointerHandled.current;
    pointerHandled.current = false;
    if (handled && event.detail > 0) return;
    open(0, 0, event.detail === 0);
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>): void {
    if (event.key !== "ArrowUp") return;
    event.preventDefault();
    open(0, 0, true);
  }

  function onTransitionEnd(event: TransitionEvent<HTMLDivElement>): void {
    if (event.target !== event.currentTarget || event.propertyName !== "transform") return;
    if (phase === "opening") finish();
    if (phase === "settling") setPhase("locked");
  }

  // `--lock-glass` (registered in lockScreen.module.css, so it can animate) turns the bottom edge to glass.
  // Coming down to rest it lands firmly instead of creeping the last few px into place.
  const easing = phase === "settling" ? LAND_EASING : SLIDE_EASING;
  const slide = `transform ${duration}ms ${easing}, --lock-glass ${duration}ms ${easing}`;
  const slideStyle = {
    transform: `translate3d(0, ${offset}px, 0)`,
    transition: phase === "dragging" || phase === "open" ? "none" : slide,
    "--lock-glass": edgeGlass(offset),
  } as CSSProperties;

  return {
    phase,
    slideStyle,
    surfaceHandlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel: endSwipe,
      onLostPointerCapture: endSwipe,
      onClick,
      onKeyDown,
    },
    pullHandlers: {
      onPointerDown: onPullDown,
      onPointerMove: onPullMove,
      onPointerUp: (event) => endPull(event, false),
      onPointerCancel: (event) => endPull(event, true),
      onLostPointerCapture: (event) => endPull(event, true),
      onClick: onPullClick,
    },
    onTransitionEnd,
  };
}
