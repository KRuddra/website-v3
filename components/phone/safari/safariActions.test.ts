import { describe, expect, it, vi } from "vitest";
import type { GuestbookAction } from "@/types/guestbook";
import { closeSafari, escapeSheet } from "./safariActions";

describe("closeSafari", () => {
  it("closes the sheet, settles, then closes the screen", () => {
    const calls: string[] = [];
    const dispatch = vi.fn((action: GuestbookAction) => void calls.push(action.type));
    closeSafari(dispatch, () => void calls.push("closeScreen"));
    expect(calls).toEqual(["closeSheet", "settle", "closeScreen"]);
  });
});

describe("escapeSheet", () => {
  it("closes the sheet and reports it took the key", () => {
    const dispatch = vi.fn();
    expect(escapeSheet(true, dispatch)).toBe(true);
    expect(dispatch).toHaveBeenCalledWith({ type: "closeSheet" });
  });

  it("does nothing and lets the app close when the sheet is shut", () => {
    const dispatch = vi.fn();
    expect(escapeSheet(false, dispatch)).toBe(false);
    expect(dispatch).not.toHaveBeenCalled();
  });
});
