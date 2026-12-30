import { describe, expect, it, vi } from "vitest";
import { CURSOR_HOVER_SELECTOR, isCursorHoverTarget, isLeavingDocument, type ClosestCapable } from "@/lib/cursorHover";

function fakeTarget(result: unknown): ClosestCapable & { closest: ReturnType<typeof vi.fn> } {
  return { closest: vi.fn(() => result) };
}

describe("CURSOR_HOVER_SELECTOR", () => {
  const parts = CURSOR_HOVER_SELECTOR.split(",").map((part) => part.trim());

  it("matches links, buttons and opted-in regions", () => {
    expect(parts).toContain("a");
    expect(parts).toContain("button");
    expect(parts).toContain("[data-cursor-hover]");
  });

  it("contains nothing else", () => {
    expect(parts).toHaveLength(3);
  });
});

describe("isCursorHoverTarget", () => {
  it.each([
    ["null", null],
    ["undefined", undefined],
    ["a plain object", {}],
    ["a string", "button"],
    ["a number", 42],
    ["an object whose closest is not a function", { closest: "a" }],
  ])("returns false for %s", (_label, target) => {
    expect(isCursorHoverTarget(target)).toBe(false);
  });

  it("returns true when closest finds a matching element", () => {
    expect(isCursorHoverTarget(fakeTarget({ tagName: "BUTTON" }))).toBe(true);
  });

  it("returns false when closest finds nothing", () => {
    expect(isCursorHoverTarget(fakeTarget(null))).toBe(false);
  });

  it("asks closest for exactly CURSOR_HOVER_SELECTOR", () => {
    const target = fakeTarget(null);
    isCursorHoverTarget(target);
    expect(target.closest).toHaveBeenCalledTimes(1);
    expect(target.closest).toHaveBeenCalledWith(CURSOR_HOVER_SELECTOR);
  });

  it("counts a nested child of a control (closest returns an ancestor)", () => {
    const ancestor = { tagName: "A" };
    const child = { closest: (selector: string) => (selector === CURSOR_HOVER_SELECTOR ? ancestor : null) };
    expect(isCursorHoverTarget(child)).toBe(true);
  });
});

describe("isLeavingDocument", () => {
  it("is true when the pointer goes to nothing, as it does on leaving the window", () => {
    expect(isLeavingDocument(null)).toBe(true);
    expect(isLeavingDocument(undefined)).toBe(true);
  });

  it("is false when the pointer moves on to another element", () => {
    expect(isLeavingDocument({ closest: () => null })).toBe(false);
  });
});
