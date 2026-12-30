import { describe, expect, it } from "vitest";
import { postingHoldMs, remainingHoldMs } from "./guestbookTiming";

describe("remainingHoldMs", () => {
  it("is what is left of the minimum", () => {
    expect(remainingHoldMs(1000, 1200, 500)).toBe(300);
  });

  it("is zero once the minimum has passed", () => {
    expect(remainingHoldMs(1000, 1600, 500)).toBe(0);
  });
});

describe("postingHoldMs", () => {
  it("holds the label after a success", () => {
    expect(postingHoldMs(true, 1000, 1200, 500)).toBe(300);
  });

  it("drops the label at once after anything but a success", () => {
    expect(postingHoldMs(false, 1000, 1200, 500)).toBe(0);
  });
});
