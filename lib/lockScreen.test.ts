import { describe, expect, it } from "vitest";
import {
  GLASS_REGULAR,
  LOCK,
  LOCK_EDGE,
  LOCK_Z_INDEX,
  OPEN_DISTANCE,
  WHEEL_IDLE,
  OPEN_VELOCITY,
  SLIDE,
  SLIDE_EASING,
  LAND_EASING,
  dragOffset,
  edgeGlass,
  PULL_HANDLE,
  formatLockDate,
  lockDuration,
  openDuration,
  pullOffset,
  wheelOffset,
  wheelReachedEnd,
  wheelLetGo,
  isWheelTail,
  WHEEL_MOMENTUM,
  shouldLock,
  shouldOpen,
} from "./lockScreen";
import { SCREEN, STATUS_Z_INDEX } from "./phoneLayout";
import { CLOCK_TOP } from "./lockDigits";

// A fixed instant: Wed Dec 2 2026, 22:52 in Toronto.
const DEC_2 = new Date("2026-12-03T03:52:00Z");

describe("dragOffset", () => {
  it("follows the pointer 1:1 upwards", () => {
    expect(dragOffset(-1)).toBe(-1);
    expect(dragOffset(-200)).toBe(-200);
  });

  it("never goes past the top of the screen", () => {
    expect(dragOffset(-5000)).toBe(-SCREEN.height);
  });

  it("gives a little downwards, with diminishing returns, and stops under 24px", () => {
    const small = dragOffset(20);
    const large = dragOffset(400);
    expect(small).toBeGreaterThan(0);
    expect(small).toBeLessThan(20);
    expect(large).toBeGreaterThan(small);
    expect(large).toBeLessThan(24);
    expect(dragOffset(0)).toBe(0);
  });

  it("treats a non-finite distance as no movement", () => {
    expect(dragOffset(Number.NaN)).toBe(0);
    expect(dragOffset(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe("shouldOpen", () => {
  it("opens once dragged far enough up, even when let go at rest", () => {
    expect(shouldOpen(-OPEN_DISTANCE, 0)).toBe(true);
    expect(shouldOpen(-OPEN_DISTANCE + 1, 0)).toBe(false);
  });

  it("opens on a quick flick up from a short drag", () => {
    expect(shouldOpen(-30, -OPEN_VELOCITY)).toBe(true);
    expect(shouldOpen(-30, -OPEN_VELOCITY / 2)).toBe(false);
  });

  it("does not open when flicked down", () => {
    expect(shouldOpen(10, 2)).toBe(false);
  });
});

describe("openDuration", () => {
  it("takes the full slide time from rest and less from part way up", () => {
    expect(openDuration(0, 0)).toBe(SLIDE.full);
    expect(openDuration(-SCREEN.height / 2, 0)).toBe(SLIDE.full / 2);
  });

  it("is no slower than the flick that started it, and never under the minimum", () => {
    expect(openDuration(0, -10)).toBe(SLIDE.min);
    const flick = openDuration(-100, -4);
    expect(flick).toBe(Math.round((SCREEN.height - 100) / 4));
    expect(flick).toBeLessThan(openDuration(-100, 0));
  });

  it("finishes from a downward overshoot as if from rest", () => {
    expect(openDuration(12, 0)).toBe(SLIDE.full);
  });
});

describe("pullOffset", () => {
  it("starts fully above the screen and follows the pointer 1:1 downwards", () => {
    expect(pullOffset(0)).toBe(-SCREEN.height);
    expect(pullOffset(100)).toBe(-SCREEN.height + 100);
  });

  it("stops once it covers the screen, and never goes above its start", () => {
    expect(pullOffset(5000)).toBe(0);
    expect(pullOffset(-50)).toBe(-SCREEN.height);
  });

  it("treats a non-finite distance as no movement", () => {
    expect(pullOffset(Number.NaN)).toBe(-SCREEN.height);
    expect(pullOffset(Number.POSITIVE_INFINITY)).toBe(-SCREEN.height);
  });
});

describe("wheelOffset", () => {
  it("carries the Lock Screen up with a scroll up, and back down with a scroll down", () => {
    expect(wheelOffset(0, 30)).toBe(-30);
    expect(wheelOffset(-30, 50)).toBe(-80);
    expect(wheelOffset(-80, -20)).toBe(-60);
  });

  it("stops at rest and at the top of the screen", () => {
    expect(wheelOffset(0, -40)).toBe(0);
    expect(wheelOffset(-10, -40)).toBe(0);
    expect(wheelOffset(-600, 5000)).toBe(-SCREEN.height);
  });

  it("reads lines and pages for mice that report them", () => {
    expect(wheelOffset(0, 3, 1)).toBe(-48);
    expect(wheelOffset(0, 1, 2)).toBe(-SCREEN.height);
  });

  it("stays at rest for a delta that is not a number", () => {
    expect(wheelOffset(-50, Number.NaN)).toBe(0);
    expect(wheelOffset(Number.NaN, 10)).toBe(0);
  });

  it("a scroll as long as a swipe that opens, opens", () => {
    expect(shouldOpen(wheelOffset(0, OPEN_DISTANCE), 0)).toBe(true);
    expect(shouldOpen(wheelOffset(0, OPEN_DISTANCE - 1), 0)).toBe(false);
  });
});

describe("wheelLetGo (trackpad momentum)", () => {
  it("is let go once the events shrink several times in a row, well below the biggest", () => {
    // Fingers moving, then the lift: momentum decays frame by frame.
    expect(wheelLetGo([30, 26, 22, 18], 32)).toBe(true);
  });

  it("is not let go while the fingers move at a steady pace", () => {
    expect(wheelLetGo([14, 12, 15, 13], 16)).toBe(false);
    expect(wheelLetGo([12, 12, 12, 12], 12)).toBe(false);
  });

  it("is not let go by a small dip near the top of the scroll's speed", () => {
    // Shrinking three times, but still near the biggest: a finger easing off, not momentum.
    expect(wheelLetGo([40, 39, 38, 37], 40)).toBe(false);
  });

  it("needs enough events to tell", () => {
    expect(wheelLetGo([20, 10, 5], 20)).toBe(false);
    expect(wheelLetGo(Array.from({ length: WHEEL_MOMENTUM.falling + 1 }, (_, i) => 40 - i * 10), 40)).toBe(true);
  });

  it("never matches a mouse wheel's equal steps, or bad input", () => {
    expect(wheelLetGo([100, 100, 100, 100], 100)).toBe(false);
    expect(wheelLetGo([30, 20, 10, 5], 0)).toBe(false);
    expect(wheelLetGo([30, 20, 10, 5], Number.NaN)).toBe(false);
  });
});

describe("isWheelTail", () => {
  it("swallows momentum: the same way, soon after, and not growing", () => {
    expect(isWheelTail(20, 18, 16)).toBe(true);
    expect(isWheelTail(-20, -18, 16)).toBe(true);
  });

  it("lets a new scroll through: the other way, after a pause, or a fresh push", () => {
    expect(isWheelTail(20, -18, 16)).toBe(false);
    expect(isWheelTail(20, 18, WHEEL_MOMENTUM.gap + 1)).toBe(false);
    expect(isWheelTail(5, 40, 16)).toBe(false);
  });

  it("does not treat an empty or bad event as momentum", () => {
    expect(isWheelTail(20, 0, 16)).toBe(false);
    expect(isWheelTail(Number.NaN, 10, 16)).toBe(false);
  });
});

describe("shouldLock", () => {
  it("locks once pulled far enough down, even when let go at rest", () => {
    expect(shouldLock(-SCREEN.height + OPEN_DISTANCE, 0)).toBe(true);
    expect(shouldLock(-SCREEN.height + OPEN_DISTANCE - 1, 0)).toBe(false);
  });

  it("locks on a quick flick down from a short pull, not on a flick up", () => {
    expect(shouldLock(-SCREEN.height + 30, OPEN_VELOCITY)).toBe(true);
    expect(shouldLock(-SCREEN.height + 30, OPEN_VELOCITY / 2)).toBe(false);
    expect(shouldLock(-SCREEN.height + 30, -2)).toBe(false);
  });
});

describe("lockDuration", () => {
  it("takes the full slide time from the top and less from part way down", () => {
    expect(lockDuration(-SCREEN.height, 0)).toBe(SLIDE.full);
    expect(lockDuration(-SCREEN.height / 2, 0)).toBe(SLIDE.full / 2);
  });

  it("is no slower than the flick that started it, and never under the minimum", () => {
    expect(lockDuration(-SCREEN.height, 10)).toBe(SLIDE.min);
    const flick = lockDuration(-600, 4);
    expect(flick).toBe(150);
    expect(flick).toBeLessThan(lockDuration(-600, 0));
    expect(lockDuration(0, 0)).toBe(SLIDE.min);
  });
});

describe("the pull-down strip", () => {
  it("sits under the app screens and the Lock Screen, over the Home Screen's own controls", () => {
    expect(PULL_HANDLE.zIndex).toBeLessThan(25);
    expect(PULL_HANDLE.zIndex).toBeGreaterThan(10);
    expect(PULL_HANDLE.zIndex).toBeLessThan(LOCK_Z_INDEX);
  });
});

describe("the glass edge", () => {
  it("is solid at rest and fully glass once the sheet has moved a little, either way", () => {
    expect(edgeGlass(0)).toBe(0);
    expect(edgeGlass(-LOCK_EDGE.reach / 2)).toBe(0.5);
    expect(edgeGlass(-LOCK_EDGE.reach)).toBe(1);
    expect(edgeGlass(-SCREEN.height)).toBe(1);
    expect(edgeGlass(12)).toBeGreaterThan(0);
    expect(edgeGlass(Number.NaN)).toBe(0);
  });

  it("is the kit's Regular glass, in a band that stays below the quick actions", () => {
    expect(LOCK_EDGE.tint).toBe(GLASS_REGULAR.tint);
    expect(LOCK_EDGE.light).toBe(GLASS_REGULAR.light);
    const circlesBottom = LOCK.quickActions.centerY + LOCK.quickActions.size / 2;
    expect(SCREEN.height - LOCK_EDGE.height).toBeGreaterThanOrEqual(circlesBottom);
  });
});

describe("formatLockDate", () => {
  it("reads like the iPhone: weekday, month, day, no commas", () => {
    expect(formatLockDate(DEC_2, "en-US", "America/Toronto")).toBe("Wed Dec 2");
  });

  it("follows the visitor's time zone", () => {
    expect(formatLockDate(DEC_2, "en-US", "UTC")).toBe("Thu Dec 3");
  });

  it("falls back to English for a bad locale or time zone instead of throwing", () => {
    expect(formatLockDate(DEC_2, "not a locale!!", "UTC")).toMatch(/^[A-Z][a-z]{2} [A-Z][a-z]{2} \d{1,2}$/);
    expect(() => formatLockDate(DEC_2, "en-US", "Mars/Olympus")).not.toThrow();
  });

  it("keeps the month and day markers of languages that write them", () => {
    expect(formatLockDate(DEC_2, "ja-JP", "America/Toronto")).toBe("12月2日(水)");
    expect(formatLockDate(DEC_2, "fr-FR", "America/Toronto")).toBe("mer. 2 déc.");
  });

  it("is empty for an invalid date", () => {
    expect(formatLockDate(new Date(Number.NaN), "en-US")).toBe("");
  });
});

describe("LOCK layout", () => {
  it("sits above app screens and below the island and status bar", () => {
    expect(LOCK_Z_INDEX).toBeGreaterThan(25);
    expect(LOCK_Z_INDEX).toBeLessThan(STATUS_Z_INDEX);
  });

  it("keeps the quick actions and home indicator on the screen", () => {
    const { size, centerY, leftX, rightX } = LOCK.quickActions;
    expect(leftX - size / 2).toBeGreaterThanOrEqual(0);
    expect(rightX + size / 2).toBeLessThanOrEqual(SCREEN.width);
    expect(centerY + size / 2).toBeLessThan(SCREEN.height - LOCK.homeIndicator.bottom - LOCK.homeIndicator.height);
  });

  it("starts the digits below the date", () => {
    expect(LOCK.date.top + LOCK.date.lineHeight).toBeLessThanOrEqual(CLOCK_TOP);
  });
});

describe("wheelReachedEnd (two-finger scroll finishes only at the end)", () => {
  it("does not open part way, even past the swipe threshold", () => {
    expect(wheelReachedEnd("open", -OPEN_DISTANCE)).toBe(false);
    expect(wheelReachedEnd("open", -(SCREEN.height - 1))).toBe(false);
  });
  it("opens once the Lock Screen is fully off the top", () => {
    expect(wheelReachedEnd("open", -SCREEN.height)).toBe(true);
  });
  it("does not lock part way, and locks once fully down", () => {
    expect(wheelReachedEnd("lock", -SCREEN.height + OPEN_DISTANCE)).toBe(false);
    expect(wheelReachedEnd("lock", -1)).toBe(false);
    expect(wheelReachedEnd("lock", 0)).toBe(true);
  });
  it("is false for a broken offset", () => {
    expect(wheelReachedEnd("open", Number.NaN)).toBe(false);
    expect(wheelReachedEnd("lock", Number.POSITIVE_INFINITY)).toBe(false);
  });
});

/** Share of a slide's time spent on its last `share` of the distance, for a CSS cubic-bezier. */
function tailTime(easing: string, share: number): number {
  const [x1, y1, x2, y2] = (easing.match(/[\d.]+/g) ?? []).map(Number) as [number, number, number, number];
  const at = (t: number, a: number, b: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  for (let s = 0; s <= 1; s += 0.0005) if (at(s, y1, y2) >= 1 - share) return 1 - at(s, x1, x2);
  return 0;
}

describe("SLIDE_EASING and LAND_EASING (slides arrive instead of creeping)", () => {
  const last48 = 48 / 556;
  it.each([
    ["SLIDE_EASING", SLIDE_EASING],
    ["LAND_EASING", LAND_EASING],
  ])("%s spends under a quarter of the slide on its last 48px", (_name, easing) => {
    expect(tailTime(easing, last48)).toBeLessThan(0.25);
  });
  it.each([
    ["SLIDE_EASING", SLIDE_EASING],
    ["LAND_EASING", LAND_EASING],
  ])("%s barely lingers on the last 4px", (_name, easing) => {
    expect(tailTime(easing, 4 / 556)).toBeLessThan(0.05);
  });
  it("still starts fast: half the distance in under a third of the time", () => {
    expect(1 - tailTime(SLIDE_EASING, 0.5)).toBeLessThan(0.33);
  });
});

describe("SLIDE (slide speed)", () => {
  it("keeps every slide quick: a full slide in 170ms, a flick or spring-back faster", () => {
    expect(SLIDE.full).toBeLessThanOrEqual(170);
    expect(SLIDE.settle).toBeLessThanOrEqual(140);
    expect(SLIDE.min).toBeLessThan(SLIDE.settle);
    expect(openDuration(0, 0)).toBeLessThanOrEqual(170);
    expect(lockDuration(-SCREEN.height, 0)).toBeLessThanOrEqual(170);
  });
  it("finishes a light let-go (no flick speed) quickly from just past the open threshold", () => {
    expect(openDuration(-OPEN_DISTANCE, 0)).toBeLessThanOrEqual(140);
    expect(lockDuration(-SCREEN.height + OPEN_DISTANCE, 0)).toBeLessThanOrEqual(140);
  });
});

describe("WHEEL_IDLE (trackpad let-go)", () => {
  it("decides a paused two-finger scroll within 100ms", () => {
    expect(WHEEL_IDLE).toBeLessThanOrEqual(100);
  });
});
