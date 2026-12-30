import { describe, expect, it } from "vitest";
import {
  CLAUDE_DOCK_INDEX,
  CLAUDE_SCREEN,
  CLAUDE_TAP_ID,
  HOME_SLOTS,
  PhoneLayoutError,
  TAP_DOCK,
  buildTapTargets,
  dockIconPosition,
  dockOrigin,
  dockTapId,
  dockTapRect,
} from "./phoneLayout";

describe("dock helpers", () => {
  it("builds ids dock-0..dock-2", () => {
    expect([0, 1, 2].map(dockTapId)).toEqual(["dock-0", "dock-1", "dock-2"]);
  });

  it("CLAUDE_TAP_ID is the id of the Claude dock index", () => {
    expect(CLAUDE_TAP_ID).toBe(dockTapId(CLAUDE_DOCK_INDEX));
    expect(CLAUDE_DOCK_INDEX).toBe(0);
  });

  it("lays dock hover rects side by side at the TAP_DOCK pitch", () => {
    for (const i of [0, 1, 2]) {
      expect(dockTapRect(i)).toEqual({
        x: TAP_DOCK.x + i * TAP_DOCK.size,
        y: TAP_DOCK.y,
        width: TAP_DOCK.size,
        height: TAP_DOCK.size,
      });
    }
  });

  it("throws PhoneLayoutError from dockTapRect and dockOrigin outside 0..2", () => {
    for (const bad of [-1, 3, 1.5, NaN]) {
      expect(() => dockTapRect(bad)).toThrow(PhoneLayoutError);
      expect(() => dockOrigin(bad)).toThrow(PhoneLayoutError);
    }
  });

  it("dockOrigin(i) is the centre of dockIconPosition(i)", () => {
    for (const i of [0, 1, 2]) {
      const r = dockIconPosition(i);
      expect(dockOrigin(i)).toEqual({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
    }
  });

  it("dockOrigin(i) lies inside dockTapRect(i)", () => {
    for (const i of [0, 1, 2]) {
      const o = dockOrigin(i);
      const t = dockTapRect(i);
      expect(o.x).toBeGreaterThan(t.x);
      expect(o.x).toBeLessThan(t.x + t.width);
      expect(o.y).toBeGreaterThan(t.y);
      expect(o.y).toBeLessThan(t.y + t.height);
    }
  });

  it("CLAUDE_SCREEN has the shared shell metrics", () => {
    expect(CLAUDE_SCREEN.motion).toBeDefined();
  });
});

describe("buildTapTargets after the dockTap refactor", () => {
  const targets = buildTapTargets();

  it("lists every home slot first, then dock-0..dock-2", () => {
    expect(targets.map((t) => t.id)).toEqual([...HOME_SLOTS.map((s) => s.id), "dock-0", "dock-1", "dock-2"]);
  });

  it("gives the dock targets the dockTapRect rects and the dock zone", () => {
    const dock = targets.slice(-3);
    dock.forEach((t, i) => {
      expect(t.rect).toEqual(dockTapRect(i));
      expect(t.zone).toBe("dock");
    });
  });

  it("puts every slot target in the screen zone", () => {
    for (const t of targets.slice(0, -3)) expect(t.zone).toBe("screen");
  });

  it("has unique ids", () => {
    expect(new Set(targets.map((t) => t.id)).size).toBe(targets.length);
  });
});
