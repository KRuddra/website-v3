import { describe, expect, it } from "vitest";
import { PHONE_SOCIAL_FOLDER } from "@/lib/phoneData";
import {
  APP_ICON,
  FOLDER_OVERLAY,
  LINKEDIN_SCREEN,
  PhoneLayoutError,
  SCREEN,
  folderIconCenter,
  folderItemRect,
  rectCenter,
} from "@/lib/phoneLayout";

describe("folderIconCenter", () => {
  it("returns a point inside the screen for every Social folder item", () => {
    PHONE_SOCIAL_FOLDER.apps.forEach((_, i) => {
      const { x, y } = folderIconCenter(i);
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(SCREEN.width);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(SCREEN.height);
    });
  });

  it("puts the first item in the first column on the icon row", () => {
    expect(folderIconCenter(0)).toEqual({
      x: FOLDER_OVERLAY.iconCentersX[0],
      y: FOLDER_OVERLAY.iconTop + APP_ICON.size / 2,
    });
  });

  it("lays items out left to right and wraps to a lower row after the last column", () => {
    const [a, b, c] = [0, 1, 2].map(folderIconCenter);
    expect(a?.x).toBeLessThan(b?.x ?? 0);
    expect(b?.x).toBeLessThan(c?.x ?? 0);
    expect(a?.y).toBe(c?.y);
    const wrapped = folderIconCenter(FOLDER_OVERLAY.columns);
    expect(wrapped.x).toBe(a?.x);
    expect(wrapped.y).toBeGreaterThan(a?.y ?? 0);
  });

  it("agrees with the centre of the folder item box (panel-relative) on the icon's column", () => {
    PHONE_SOCIAL_FOLDER.apps.forEach((_, i) => {
      expect(folderIconCenter(i).x).toBeCloseTo(rectCenter(folderItemRect(i)).x + FOLDER_OVERLAY.panel.x, 6);
    });
  });

  it.each([-1, 1.5, Number.NaN])("throws PhoneLayoutError for index %s", (index) => {
    expect(() => folderIconCenter(index)).toThrow(PhoneLayoutError);
  });
});

describe("LINKEDIN_SCREEN", () => {
  it("shrinks the screen to icon size at the start of the grow animation", () => {
    expect(LINKEDIN_SCREEN.startScale).toBeCloseTo(APP_ICON.size / SCREEN.width, 10);
    expect(LINKEDIN_SCREEN.startScale).toBeGreaterThan(0);
    expect(LINKEDIN_SCREEN.startScale).toBeLessThan(1);
  });

  it("scales the start radius so it renders at the app icon's radius", () => {
    expect(LINKEDIN_SCREEN.startRadius * LINKEDIN_SCREEN.startScale).toBeCloseTo(APP_ICON.radius, 6);
    expect(LINKEDIN_SCREEN.endRadius).toBe(SCREEN.radius);
  });

  it("uses a shorter reduced-motion duration than the normal open and close", () => {
    const { motion } = LINKEDIN_SCREEN;
    expect(motion.reducedMs).toBeGreaterThan(0);
    expect(motion.reducedMs).toBeLessThan(motion.openMs);
    expect(motion.reducedMs).toBeLessThan(motion.closeMs);
  });

  it("sits above the folder overlay and fits its chrome inside the screen", () => {
    expect(LINKEDIN_SCREEN.zIndex).toBeGreaterThan(FOLDER_OVERLAY.overlayZIndex);
    expect(LINKEDIN_SCREEN.statusClearance + LINKEDIN_SCREEN.navHeight).toBeLessThan(SCREEN.height);
    expect(LINKEDIN_SCREEN.padX * 2).toBeLessThan(SCREEN.width);
  });

  it("collapses every section to at least one item", () => {
    for (const count of Object.values(LINKEDIN_SCREEN.collapsed)) {
      expect(count).toBeGreaterThan(0);
    }
  });
});
