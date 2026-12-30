import { describe, expect, it } from "vitest";
import { SCREEN, CLAUDE_TAP_ID, MAPS_TAP_ID, SAFARI_DOCK_INDEX, SAFARI_SCREEN, SAFARI_TAP_ID, TAP_DOCK, buildTapTargets, dockTapId } from "./phoneLayout";

describe("Safari dock wiring", () => {
  it("is the second dock icon, with a tap id that exists in the tap targets", () => {
    expect(SAFARI_DOCK_INDEX).toBe(1);
    expect(SAFARI_TAP_ID).toBe(dockTapId(SAFARI_DOCK_INDEX));
    expect(buildTapTargets().some((t) => t.id === SAFARI_TAP_ID)).toBe(true);
    expect(SAFARI_DOCK_INDEX).toBeLessThan(TAP_DOCK.count);
  });

  it("does not share its tap id with Claude or Maps", () => {
    expect(new Set([CLAUDE_TAP_ID, SAFARI_TAP_ID, MAPS_TAP_ID]).size).toBe(3);
  });

  it("extends the shared shell with the bar and sheet metrics", () => {
    expect(SAFARI_SCREEN.motion).toBeDefined();
    expect(SAFARI_SCREEN.barHeight).toBe(48);
    expect(SAFARI_SCREEN.barBottomPad).toBe(24);
  });

  it("makes the sign sheet tall enough for its rows, on the 4px grid, and leaves at least 48px of the screen above it", () => {
    // Padding 8, title row 44, pad 207, tools 8 + 44 + 4 + 44, note 12 + 68, name 12 + 44, message 12 + 18, Post 44, padding 28.
    const rows = 8 + 44 + 207 + (8 + 44 + 4 + 44) + (12 + 68) + (12 + 44) + (12 + 18) + 44 + 28;
    expect(rows).toBe(597);
    expect(SAFARI_SCREEN.sheetHeight).toBeGreaterThanOrEqual(rows);
    expect(SAFARI_SCREEN.sheetHeight % 4).toBe(0);
    expect(SAFARI_SCREEN.sheetHeight - rows).toBeLessThan(4);
    expect(SCREEN.height - SAFARI_SCREEN.sheetHeight).toBeGreaterThanOrEqual(48);
  });
});
