import { describe, expect, it } from "vitest";
import { isComposingKey, isDismissKey, isExternalHref, isTabbable, tabWrapTarget } from "@/lib/folderDialog";

describe("tabWrapTarget", () => {
  it("lets the browser handle Tab and Shift+Tab between the ends", () => {
    expect(tabWrapTarget(0, 3, false)).toBe(-1);
    expect(tabWrapTarget(1, 3, false)).toBe(-1);
    expect(tabWrapTarget(1, 3, true)).toBe(-1);
    expect(tabWrapTarget(2, 3, true)).toBe(-1);
  });

  it("wraps Tab on the last item to the first and Shift+Tab on the first to the last", () => {
    expect(tabWrapTarget(2, 3, false)).toBe(0);
    expect(tabWrapTarget(0, 3, true)).toBe(2);
  });

  it("stays on the only item", () => {
    expect(tabWrapTarget(0, 1, false)).toBe(0);
    expect(tabWrapTarget(0, 1, true)).toBe(0);
  });

  it("pulls focus in from outside the dialog", () => {
    expect(tabWrapTarget(-1, 3, false)).toBe(0);
    expect(tabWrapTarget(-1, 3, true)).toBe(2);
  });

  it("continues naturally from a non-item between items (half step positions)", () => {
    // Focus on a paragraph with one item before it and one after, in a list of 2.
    expect(tabWrapTarget(0.5, 2, false)).toBe(-1);
    expect(tabWrapTarget(0.5, 2, true)).toBe(-1);
  });

  it("wraps from a non-item that is past the last or before the first item", () => {
    expect(tabWrapTarget(2.5, 3, false)).toBe(0); // 3 items before it
    expect(tabWrapTarget(-0.5, 3, true)).toBe(2); // none before it
    expect(tabWrapTarget(-0.5, 3, false)).toBe(-1);
  });

  it("returns -1 when there is nothing to focus", () => {
    for (const current of [-1, 0, 3]) for (const shift of [false, true]) expect(tabWrapTarget(current, 0, shift)).toBe(-1);
  });
});

describe("isTabbable", () => {
  const el = (over: Partial<HTMLElement>) => over as HTMLElement;

  it("rejects elements inside an inert subtree", () => {
    expect(isTabbable(el({ closest: () => ({}) as Element }))).toBe(false);
  });

  it("rejects elements that are not visible when checkVisibility exists", () => {
    expect(isTabbable(el({ closest: () => null, checkVisibility: () => false }))).toBe(false);
  });

  it("accepts visible elements, and any element when checkVisibility is unavailable", () => {
    expect(isTabbable(el({ closest: () => null, checkVisibility: () => true }))).toBe(true);
    expect(isTabbable(el({ closest: () => null }))).toBe(true);
  });
});

describe("isDismissKey", () => {
  it("accepts Escape", () => {
    expect(isDismissKey("Escape")).toBe(true);
  });

  // Current behaviour: production also accepts the legacy "Esc" (old Edge/IE) value.
  it("also accepts the legacy Esc value", () => {
    expect(isDismissKey("Esc")).toBe(true);
  });

  it("rejects every other key, including near misses", () => {
    for (const key of ["Enter", " ", "Tab", "Backspace", "ArrowLeft", "q", "escape", "ESCAPE", "Escape ", "Esc ", ""]) {
      expect(isDismissKey(key), JSON.stringify(key)).toBe(false);
    }
  });
});

describe("isExternalHref", () => {
  it("is true for http and https URLs", () => {
    expect(isExternalHref("https://linkedin.com/in/x")).toBe(true);
    expect(isExternalHref("http://example.com")).toBe(true);
  });

  it("ignores scheme case", () => {
    expect(isExternalHref("HTTPS://example.com")).toBe(true);
  });

  it("is false for mailto, in-page, site-relative and protocol-less links", () => {
    for (const href of ["mailto:a@b.c", "#home-screen", "/resume.pdf", "", "tel:123", "javascript:alert(1)", "ftp://x.y", "linkedin.com/in/x", "//example.com", " https://example.com"]) {
      expect(isExternalHref(href)).toBe(false);
    }
  });
});

describe("isComposingKey", () => {
  it("is true while an input method is composing", () => {
    expect(isComposingKey({ isComposing: true, keyCode: 27 })).toBe(true);
    expect(isComposingKey({ isComposing: false, keyCode: 229 })).toBe(true);
  });

  it("is false for an ordinary key press", () => {
    expect(isComposingKey({ isComposing: false, keyCode: 27 })).toBe(false);
    expect(isComposingKey({})).toBe(false);
  });
});
