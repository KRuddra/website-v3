import { describe, expect, it } from "vitest";
import { NOTES_NAV_INITIAL, backTarget, notesNavReducer } from "./notesNav";
import type { NotesNavState } from "./notesNav";

const detail: NotesNavState = { view: "detail", slug: "bjj" };

describe("notesNavReducer", () => {
  it("starts on the list with no slug", () => {
    expect(NOTES_NAV_INITIAL).toEqual({ view: "list", slug: null });
  });

  it("opens a note from the list", () => {
    expect(notesNavReducer(NOTES_NAV_INITIAL, { type: "open", slug: "bjj" })).toEqual(detail);
  });

  it("switches note when opened from a detail", () => {
    expect(notesNavReducer(detail, { type: "open", slug: "ml" })).toEqual({ view: "detail", slug: "ml" });
  });

  it("goes back from detail to list", () => {
    expect(notesNavReducer(detail, { type: "back" })).toEqual(NOTES_NAV_INITIAL);
  });

  it("keeps the same state object when back is pressed on the list", () => {
    expect(notesNavReducer(NOTES_NAV_INITIAL, { type: "back" })).toBe(NOTES_NAV_INITIAL);
  });

  it("resets a detail to the list", () => {
    expect(notesNavReducer(detail, { type: "reset" })).toEqual(NOTES_NAV_INITIAL);
  });

  it("keeps the same state object when reset on the list", () => {
    expect(notesNavReducer(NOTES_NAV_INITIAL, { type: "reset" })).toBe(NOTES_NAV_INITIAL);
  });

  it("does not mutate the previous state", () => {
    const before = { ...detail };
    notesNavReducer(detail, { type: "back" });
    expect(detail).toEqual(before);
  });
});

describe("backTarget", () => {
  it("returns to the list from a detail", () => {
    expect(backTarget(detail)).toBe("list");
  });

  it("closes Notes from the list", () => {
    expect(backTarget(NOTES_NAV_INITIAL)).toBe("close");
  });
});
