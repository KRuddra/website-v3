import { describe, expect, it } from "vitest";
import { CENTRE_H, CENTRE_W, CLOCK_SCREEN_WIDTH, GLYPH_GAP, LockDigitError, STROKE, layoutClock } from "./lockDigits";

/** Every number in a path, so a test can check nothing is NaN or outside the glyph's box. */
function numbers(path: string): number[] {
  return (path.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
}

describe("layoutClock", () => {
  it("draws every digit and the colon", () => {
    const { glyphs } = layoutClock("0123456789:");
    expect(glyphs.map((glyph) => glyph.character).join("")).toBe("0123456789:");
    for (const glyph of glyphs) {
      const drawn = glyph.path !== "" || glyph.dots.length > 0;
      expect(drawn, glyph.character).toBe(true);
    }
  });

  it("keeps every centre line inside the glyph's box", () => {
    for (const glyph of layoutClock("0123456789").glyphs) {
      expect(glyph.path, glyph.character).not.toMatch(/NaN|undefined/);
      // Arc commands carry radii and flags too: all of those are within the box's range as well.
      for (const value of numbers(`${glyph.path} ${glyph.fill}`)) {
        // A flat top starts half a stroke above the centre line, and the flag of the 1 reaches as far left.
        expect(value, glyph.character).toBeGreaterThanOrEqual(-STROKE / 2);
        expect(value, glyph.character).toBeLessThanOrEqual(CENTRE_H);
      }
    }
  });

  it("draws the colon as two dots and no stroke", () => {
    const [colon] = layoutClock(":").glyphs;
    expect(colon.path).toBe("");
    expect(colon.dots).toHaveLength(2);
  });

  it("centres the clock in the screen and keeps it inside it", () => {
    for (const text of ["10:57", "9:41", "12:00", "00:00", "1:11", "07:07", "7:47"]) {
      const { left, right } = layoutClock(text);
      expect(left, text).toBeGreaterThanOrEqual(0);
      expect(right, text).toBeLessThanOrEqual(CLOCK_SCREEN_WIDTH);
      expect(left + right, text).toBeCloseTo(CLOCK_SCREEN_WIDTH, 6);
    }
  });

  it("places glyphs left to right with the same gap between their outer edges", () => {
    const { glyphs, left } = layoutClock("00");
    expect(glyphs[0].x).toBeCloseTo(left + STROKE / 2, 6);
    expect(glyphs[1].x - glyphs[0].x).toBeCloseTo(CENTRE_W + STROKE + GLYPH_GAP, 6);
  });

  it("gives the 1 a filled flag and no other digit a filled part", () => {
    const filled = layoutClock("0123456789").glyphs.filter((glyph) => glyph.fill !== "").map((glyph) => glyph.character);
    expect(filled).toEqual(["1"]);
  });

  it("draws the 7 straight: a flat top bar and one diagonal, with no curve", () => {
    const [seven] = layoutClock("7").glyphs;
    expect(seven.path).toMatch(/^M-?[\d.]+ 0H[\d.]+L[\d.]+ [\d.]+$/);
    expect(seven.path).not.toMatch(/[AQCS]/);
    const [, barEnd, footX, footY] = /H([\d.]+)L([\d.]+) ([\d.]+)$/.exec(seven.path) ?? [];
    // The bar is longer than any other digit is wide, and starts at the outer edge.
    expect(Number(barEnd)).toBeGreaterThan(CENTRE_W);
    expect(seven.path.startsWith(`M${-STROKE / 2} 0`)).toBe(true);
    expect(Number(footY)).toBe(CENTRE_H);
    expect(Number(footX)).toBeLessThan(CENTRE_W / 2);
  });

  it("lays out nothing for an empty time", () => {
    expect(layoutClock("").glyphs).toEqual([]);
  });

  it("refuses a character it has no numeral for", () => {
    expect(() => layoutClock("10:57 PM")).toThrow(LockDigitError);
  });
});
