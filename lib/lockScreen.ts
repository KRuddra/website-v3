import { SCREEN } from "./phoneLayout";

/**
 * The Lock Screen in front of the Home Screen on /phone: layout in screen px, and the pure rules
 * for the swipe up that opens it. The component is components/phone/lock/LockScreen.tsx.
 */

/**
 * Above the Home Screen and any app screen (25), below the island and status bar (30). The strip
 * that pulls it back down (`PULL_HANDLE`) sits under the app screens, so only the Home Screen has it.
 */
export const LOCK_Z_INDEX = 29;

export const LOCK = {
  /** Carrier name where the status bar shows the time once unlocked, as on the owner's phone. */
  carrier: "TELUS",
  date: { top: 60, fontSize: 17, lineHeight: 22 },
  /** Flashlight and camera: glass circles centred on these points. */
  quickActions: { size: 44, centerY: 590, leftX: 57, rightX: 243 },
  hint: { centerY: 590, fontSize: 12 },
  homeIndicator: { width: 108, height: 5, bottom: 8 },
} as const;

/**
 * The Liquid Glass material the clock is made of: "Regular" from the "Apple Liquid Glass iOS 26
 * (Control Center UI Kit)" Figma community file (Ramesh Vishwakarma), whose values are measured
 * from Apple's iOS 26 kit: blur 6 · depth 80 · refraction 0.6 · dispersion 0 · light 0.7 @ 315°
 * ("Frosted; use over wallpapers"), tinted white at 6% over dark backgrounds.
 */
export const GLASS_REGULAR = { blur: 6, depth: 80, refraction: 0.6, light: 0.7, lightAngle: 315, tint: 0.06 } as const;

/** Figma's glass units are its own: screen px per unit, tuned by eye on the phone's numerals. */
const GLASS_SCALE = { depth: 0.2, refraction: 33, light: 0.55 } as const;
/** The numerals' stroke is 17px: the curved edge can't be wider than about half of it. */
const MAX_BEVEL = 17 / 2 / 2;

/**
 * The look of the glass clock (components/phone/lock/LockClock.tsx), in screen px, matched to the
 * owner's own Lock Screen: each numeral a polished glass rod that shows the wallpaper behind it,
 * brighter and richer, gold over the gold and pearl over the pale sheet.
 * - `frost`, `refraction`, `bevel`: the kit's Regular glass (blur, refraction, depth), as above.
 * - `saturate`, `lift`: how much richer and brighter the wallpaper is through the glass; `lift` is
 *   a gamma curve, so dark parts of the wallpaper come up a lot and light ones stay light.
 * - `base`: the glass's own pale light, mixed in so it stays light over dark wallpaper.
 * - `rod`: the roundness, dark at a stroke's sides and bright down its middle (a lookup table
 *   from the stroke's blurred shape, edge to middle).
 * - `shade`: a darker band down the far side of each stroke, away from the light.
 * - `glint`: bright bands where the wallpaper's lit fold edges pass behind a numeral.
 * - `edgeLine`: a fine light line just inside every edge.
 * - `streak`: the bright line down each stroke on its lit side; `rim`: the lit top-left edge.
 * - `warmth`: a gold light added on the left of the wallpaper the glass sees.
 */
export const LOCK_GLASS = {
  frost: GLASS_REGULAR.blur * 0.17,
  refraction: GLASS_REGULAR.refraction * GLASS_SCALE.refraction * 1.8,
  bevel: Math.min(GLASS_REGULAR.depth * GLASS_SCALE.depth, MAX_BEVEL),
  saturate: 1.45,
  lift: { exponent: 0.62, amplitude: 1.18, offset: 0.02 },
  base: { color: "#f3cfa6", amount: 0.16 },
  rod: { spread: 3.5, profile: "0.6 0.8 0.92 1 1.06 1.1 1.12" },
  streak: { inset: 3.5, offset: 1.5, blur: 1.8, opacity: GLASS_REGULAR.light * 0.7 },
  glint: { width: 20, blur: 7, opacity: 0.75 },
  edgeLine: { width: 0.5, opacity: 0.3 },
  shade: { width: 3, blur: 1.4, color: "#5a3a22", opacity: 0.22 },
  rim: { offset: 0.8, blur: 0.45, opacity: GLASS_REGULAR.light * 0.8 },
  warmth: { cx: 40, cy: 215, r: 200, color: "#e48c4c", opacity: 0.75 },
  outline: { width: 0.35, color: "#3c2410", opacity: 0.5 },
  shadow: { blur: 3, dy: 1.5, opacity: 0.22 },
} as const;

/**
 * The Lock Screen's bottom edge while it travels: a band of the same Regular glass, so the Home
 * Screen shows through it, frosted, as the sheet goes up or comes down. At rest the edge is solid.
 * - `height`: the band, kept clear of the flashlight and camera circles above it.
 * - `reach`: how far (screen px) the sheet must have moved for the edge to be fully glass.
 * - `clear`: how much of the wallpaper is gone at the very edge (the rest tints the glass).
 */
export const LOCK_EDGE = {
  height: 36,
  radius: 28,
  reach: 48,
  clear: 0.9,
  blur: GLASS_REGULAR.blur * 1.5,
  tint: GLASS_REGULAR.tint,
  light: GLASS_REGULAR.light,
} as const;

/** How much of the edge is glass (0 to 1) with the Lock Screen `offset` px from rest. */
export function edgeGlass(offset: number): number {
  if (!Number.isFinite(offset)) return 0;
  return Math.min(1, Math.abs(offset) / LOCK_EDGE.reach);
}

/** How far up (screen px) a drag must go, or how fast (px/ms) a flick must be, to open. */
export const OPEN_DISTANCE = 120;
export const OPEN_VELOCITY = 0.5;
/** Below this many px a press is a tap, which also opens: a mouse can't be expected to swipe. */
export const TAP_SLOP = 6;

/**
 * Durations of the slide, in ms. A full-height slide takes the longest; a flick can be quicker.
 * Tuned twice: 360 / 160 / 280, then 240 / 120 / 200, both still slow on a light let-go, which
 * has no flick speed to shorten it and so always takes the distance-based time.
 */
export const SLIDE = { full: 170, min: 80, settle: 140 } as const;
/**
 * The slide up (opening): fast at the start, so the response reads as instant, and still moving
 * when it arrives instead of creeping in. A curve ending flat (y2 = 1) spends most of the slide
 * on its last few px: the first cut, (0.32, 0.72, 0, 1), spent ~60% of it on the last 48px and
 * ~24% on the last 4px, which read as lag just before the Home Screen was uncovered. This one
 * spends ~22% and ~3%: it lands with a little speed left.
 */
export const SLIDE_EASING = "cubic-bezier(0.2, 0.5, 0.6, 0.9)";
/**
 * The slide down to rest (locking, or springing back): the same curve. The earlier landing curve,
 * (0.25, 0.7, 0.6, 1), still spent ~35% of the slide on its last 48px and crept over the screen.
 */
export const LAND_EASING = SLIDE_EASING;

/**
 * Where the Lock Screen sits for a finger `dy` px from where it went down (negative is up).
 * Up follows the finger 1:1; down gives a little, with diminishing returns, then stops.
 */
export function dragOffset(dy: number): number {
  if (!Number.isFinite(dy)) return 0;
  if (dy <= 0) return Math.max(dy, -SCREEN.height);
  return 24 * (1 - Math.exp(-dy / 80));
}

/** Whether letting go at `offset` (px, negative is up) moving at `velocity` (px/ms) opens the phone. */
export function shouldOpen(offset: number, velocity: number): boolean {
  return -offset >= OPEN_DISTANCE || velocity <= -OPEN_VELOCITY;
}

/**
 * How long the rest of the slide up takes from `offset`: in proportion to the distance left, no
 * slower than the flick that started it, and never under `SLIDE.min`.
 */
export function openDuration(offset: number, velocity: number): number {
  const remaining = Math.max(0, SCREEN.height + Math.min(0, offset));
  const byDistance = (remaining / SCREEN.height) * SLIDE.full;
  const byFlick = velocity < 0 ? remaining / -velocity : Infinity;
  return Math.round(Math.max(SLIDE.min, Math.min(byDistance, byFlick)));
}

/**
 * A two-finger scroll that pauses this long (ms) short of opening has been let go. Mouse wheel
 * steps in one spin come well under this apart; 140 made a light trackpad let-go wait visibly.
 */
export const WHEEL_IDLE = 100;

/**
 * Trackpad momentum. Once the fingers lift, the browser keeps sending scroll events for up to a
 * second, each smaller than the last. Waiting for them to stop made the Lock Screen creep and then
 * slide late, so the first run of shrinking events counts as the fingers lifting.
 * - `falling`: this many events in a row, each smaller than the one before...
 * - `ratio`: ...ending at or below this share of the scroll's biggest event.
 * - `gap`: events of the same stream arrive closer than this (ms); a longer pause starts a new one.
 */
export const WHEEL_MOMENTUM = { falling: 3, ratio: 0.75, gap: 120 } as const;

/**
 * Whether a two-finger scroll has been let go, from the sizes (px, oldest first) of its latest
 * events and the biggest it has had: they have shrunk `falling` times in a row, well below the biggest.
 * A mouse wheel's steps are all one size, so it never matches; its scroll ends on `WHEEL_IDLE`.
 */
export function wheelLetGo(sizes: readonly number[], biggest: number): boolean {
  const { falling, ratio } = WHEEL_MOMENTUM;
  if (sizes.length < falling + 1 || !Number.isFinite(biggest) || biggest <= 0) return false;
  const recent = sizes.slice(-(falling + 1));
  for (let i = 1; i < recent.length; i++) {
    if (!((recent[i] ?? 0) < (recent[i - 1] ?? 0))) return false;
  }
  return (recent[recent.length - 1] ?? 0) <= biggest * ratio;
}

/**
 * Whether a scroll event of `deltaY`, `elapsed` ms after the last one of a stream that was already
 * decided, is still that stream's momentum (so it is swallowed, not the start of a new scroll):
 * the same way, soon after, and no bigger than twice the last, since momentum only shrinks.
 */
export function isWheelTail(lastDelta: number, deltaY: number, elapsed: number): boolean {
  if (!Number.isFinite(deltaY) || !Number.isFinite(lastDelta) || deltaY === 0) return false;
  if (Math.sign(deltaY) !== Math.sign(lastDelta) || elapsed > WHEEL_MOMENTUM.gap) return false;
  return Math.abs(deltaY) <= Math.abs(lastDelta) * 2 + 2;
}
/** Screen px for one wheel "line", for mice that report lines instead of pixels. */
const WHEEL_LINE = 16;

/**
 * Where the Lock Screen sits after a wheel or trackpad scroll of `deltaY` from `offset`. Scrolling
 * the way that moves a page up (two fingers up on a trackpad) carries the Lock Screen up with it;
 * it never goes below rest. `deltaMode` is the WheelEvent's: 0 pixels, 1 lines, 2 pages.
 */
export function wheelOffset(offset: number, deltaY: number, deltaMode = 0): number {
  if (!Number.isFinite(offset) || !Number.isFinite(deltaY)) return 0;
  const unit = deltaMode === 1 ? WHEEL_LINE : deltaMode === 2 ? SCREEN.height : 1;
  return Math.min(0, Math.max(-SCREEN.height, offset - deltaY * unit));
}

/**
 * Whether a two-finger scroll has carried the Lock Screen all the way (fully off the top when
 * opening, fully down when locking). Only then does it finish before the fingers lift: short of
 * that it follows the fingers, and letting go decides.
 */
export function wheelReachedEnd(kind: "open" | "lock", offset: number): boolean {
  if (!Number.isFinite(offset)) return false;
  return kind === "open" ? offset <= -SCREEN.height : offset >= 0;
}

/** The strip at the top of the Home Screen a pull down starts from: the status bar's height. */
export const PULL_HANDLE = { height: 40, zIndex: 24 } as const;

/**
 * Where the Lock Screen sits when pulled down over the Home Screen by a finger `dy` px below
 * where it went down: it starts fully above the screen, follows 1:1 and stops when it covers it.
 */
export function pullOffset(dy: number): number {
  if (!Number.isFinite(dy)) return -SCREEN.height;
  return Math.min(0, Math.max(-SCREEN.height, dy - SCREEN.height));
}

/** Whether letting go of a pull down at `offset` moving at `velocity` (px/ms, positive is down) locks the phone. */
export function shouldLock(offset: number, velocity: number): boolean {
  return offset + SCREEN.height >= OPEN_DISTANCE || velocity >= OPEN_VELOCITY;
}

/** How long the rest of the slide down takes from `offset`: the mirror of `openDuration`. */
export function lockDuration(offset: number, velocity: number): number {
  const remaining = Math.min(SCREEN.height, Math.max(0, -offset));
  const byDistance = (remaining / SCREEN.height) * SLIDE.full;
  const byFlick = velocity > 0 ? remaining / velocity : Infinity;
  return Math.round(Math.max(SLIDE.min, Math.min(byDistance, byFlick)));
}

/**
 * "Wed Dec 2": weekday, month and day in the visitor's locale, without the commas
 * Intl puts between them. Falls back to en-US for a bad locale; never throws.
 */
export function formatLockDate(date: Date, locale?: string, timeZone?: string): string {
  if (!Number.isFinite(date.getTime())) return "";
  const options: Intl.DateTimeFormatOptions = {
    weekday: "short",
    month: "short",
    day: "numeric",
    numberingSystem: "latn",
    ...(timeZone === undefined ? {} : { timeZone }),
  };
  const parts = partsOrFallback(date, locale, options);
  // Only separators made of commas and spaces go; 月 and 日 in Japanese or Chinese are part of the date.
  return parts
    .map((part) => (part.type === "literal" && SEPARATOR.test(part.value) ? " " : part.value))
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

const SEPARATOR = /^[\s,，、]+$/;

function partsOrFallback(date: Date, locale: string | undefined, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormatPart[] {
  try {
    return new Intl.DateTimeFormat(locale, options).formatToParts(date);
  } catch (error) {
    // Only a bad locale or time zone is expected here; anything else is a real bug.
    if (!(error instanceof RangeError)) throw error;
    const fallback: Intl.DateTimeFormatOptions = { ...options, timeZone: undefined };
    return new Intl.DateTimeFormat("en-US", fallback).formatToParts(date);
  }
}
