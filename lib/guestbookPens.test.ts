import { describe, expect, it } from "vitest";
import { DEFAULT_SIZE, ERASER_WIDTHS, INKS, PAPER_COLOR, PEN_WIDTHS, STROKE_SIZES, isPenId, isStrokeSize, penColor, readStrokeSize, strokeWidthOf } from "./guestbookPens";

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255);
  const [r, g, b] = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastWithPaper(hex: string): number {
  const paper = luminance(PAPER_COLOR);
  const ink = luminance(hex);
  return (paper + 0.05) / (ink + 0.05);
}

describe("inks", () => {
  it("are the eight colours, in the order of the colour row, with the original three unchanged", () => {
    expect(INKS.map((ink) => ink.id)).toEqual(["black", "grey", "red", "orange", "yellow", "green", "blue", "purple"]);
    expect(penColor("black")).toBe("#18181b");
    expect(penColor("blue")).toBe("#1d4ed8");
    expect(penColor("red")).toBe("#dc2626");
  });

  it.each(INKS.map((ink) => [ink.id, ink.color] as const))("shows %s at 3:1 or better against the white paper", (_id, color) => {
    expect(contrastWithPaper(color)).toBeGreaterThanOrEqual(3);
  });

  it("gives every ink its own colour, none of them the paper's", () => {
    const colours = INKS.map((ink) => ink.color);
    expect(new Set(colours).size).toBe(colours.length);
    expect(colours).not.toContain(PAPER_COLOR);
  });

  it("paints the eraser in the paper's colour", () => {
    expect(penColor("eraser")).toBe(PAPER_COLOR);
  });
});

describe("widths", () => {
  it("grow with the size, thin close to the old fixed line (6) and thick a marker (28 to 32)", () => {
    expect(PEN_WIDTHS[1]).toBe(6);
    expect(PEN_WIDTHS[2]).toBeGreaterThan(PEN_WIDTHS[1]);
    expect(PEN_WIDTHS[3]).toBeGreaterThan(PEN_WIDTHS[2]);
    expect(PEN_WIDTHS[3]).toBeGreaterThanOrEqual(28);
    expect(PEN_WIDTHS[3]).toBeLessThanOrEqual(32);
  });

  it("make the eraser wider than the pen of the same size, and growing too", () => {
    for (const size of STROKE_SIZES) expect(ERASER_WIDTHS[size]).toBeGreaterThan(PEN_WIDTHS[size]);
    expect(ERASER_WIDTHS[2]).toBeGreaterThan(ERASER_WIDTHS[1]);
    expect(ERASER_WIDTHS[3]).toBeGreaterThan(ERASER_WIDTHS[2]);
  });

  it("are picked by pen and size", () => {
    expect(strokeWidthOf("red", 2)).toBe(PEN_WIDTHS[2]);
    expect(strokeWidthOf("eraser", 3)).toBe(ERASER_WIDTHS[3]);
  });
});

describe("validation", () => {
  it("knows every pen, the eraser too, and nothing else", () => {
    for (const ink of INKS) expect(isPenId(ink.id)).toBe(true);
    expect(isPenId("eraser")).toBe(true);
    for (const bad of ["teal", "", "Black", 3, null, undefined, {}]) expect(isPenId(bad)).toBe(false);
  });

  it("knows the sizes 1, 2 and 3 and nothing else", () => {
    for (const size of [1, 2, 3]) expect(isStrokeSize(size)).toBe(true);
    for (const bad of [0, 4, 1.5, "1", null, undefined, Number.NaN]) expect(isStrokeSize(bad)).toBe(false);
  });

  it("reads a missing size as thin, a valid one as it is, and an unknown one as undefined", () => {
    expect(DEFAULT_SIZE).toBe(1);
    expect(readStrokeSize(undefined)).toBe(1);
    expect(readStrokeSize(3)).toBe(3);
    expect(readStrokeSize(null)).toBeUndefined();
    expect(readStrokeSize(7)).toBeUndefined();
    expect(readStrokeSize("2")).toBeUndefined();
  });
});
