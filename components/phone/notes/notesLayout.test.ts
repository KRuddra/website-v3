import { describe, expect, it } from "vitest";
import {
  APP_ICON,
  HOME_SLOTS,
  INSTAGRAM_SCREEN,
  DISCORD_SCREEN,
  LINKEDIN_SCREEN,
  NOTES_SCREEN,
  NOTES_SLOT_ID,
  SCREEN,
  getSlot,
  slotContentRect,
  slotOrigin,
} from "@/lib/phoneLayout";

describe("slotOrigin", () => {
  it("is the centre of the notes slot's icon rect", () => {
    const rect = slotContentRect(getSlot(NOTES_SLOT_ID));
    expect(slotOrigin(NOTES_SLOT_ID)).toEqual({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 });
    expect(rect.width).toBe(APP_ICON.size);
  });

  it("lies within the screen for every home slot", () => {
    for (const slot of HOME_SLOTS) {
      const { x, y } = slotOrigin(slot.id);
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(SCREEN.width);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(SCREEN.height);
    }
  });

  it("throws for an unknown slot", () => {
    expect(() => slotOrigin("nope")).toThrow();
  });
});

describe("NOTES_SCREEN", () => {
  it("adds positive push and pop durations to the shared motion", () => {
    expect(NOTES_SCREEN.motion.pushMs).toBeGreaterThan(0);
    expect(NOTES_SCREEN.motion.popMs).toBeGreaterThan(0);
    expect(NOTES_SCREEN.motion.popMs).toBeLessThanOrEqual(NOTES_SCREEN.motion.pushMs);
  });

  it("keeps the shared open/close motion unchanged", () => {
    expect(NOTES_SCREEN.motion.openMs).toBe(LINKEDIN_SCREEN.motion.openMs);
    expect(NOTES_SCREEN.motion.closeMs).toBe(LINKEDIN_SCREEN.motion.closeMs);
    expect(NOTES_SCREEN.startScale).toBe(LINKEDIN_SCREEN.startScale);
    expect(NOTES_SCREEN.zIndex).toBe(LINKEDIN_SCREEN.zIndex);
  });

  it("leaves the other screens' motion without push/pop", () => {
    for (const m of [DISCORD_SCREEN.motion, INSTAGRAM_SCREEN.motion, LINKEDIN_SCREEN.motion]) {
      expect(m).not.toHaveProperty("pushMs");
    }
  });
});
