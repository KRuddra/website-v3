import { describe, expect, it } from "vitest";
import { MAPS_DOCK_INDEX, MAPS_FONT_STACK, MAPS_SCREEN, MAPS_TAP_ID, SCREEN, TAP_DOCK, buildTapTargets, dockTapId } from "./phoneLayout";

import { PIN_HEIGHT, PIN_SELECTED_SCALE } from "@/lib/placePins";

const SELECTED_PIN_HEIGHT = Math.ceil(PIN_HEIGHT * PIN_SELECTED_SCALE);

describe("MAPS_SCREEN layout", () => {
  it("has the map end exactly where the sheet starts, and together they fill the screen", () => {
    expect(MAPS_SCREEN.mapHeight + MAPS_SCREEN.sheetHeight).toBe(SCREEN.height);
  });

  it("ends the chips above the map's bottom attribution band", () => {
    const chipsBottom = MAPS_SCREEN.chipsTop + MAPS_SCREEN.chipHeight;
    expect(chipsBottom).toBeLessThanOrEqual(MAPS_SCREEN.mapHeight - MAPS_SCREEN.attributionBand);
  });

  it("puts the back button and the chips in one row, inside the map", () => {
    expect(MAPS_SCREEN.barTop).toBe(MAPS_SCREEN.chipsTop);
    expect(MAPS_SCREEN.barHeight).toBe(MAPS_SCREEN.chipHeight);
    expect(MAPS_SCREEN.chipsTop + MAPS_SCREEN.chipHeight).toBeLessThan(MAPS_SCREEN.mapHeight);
  });

  it("has the 40px sheet header above the list, and the fit, sketch and selection geometry of the one-row bar", () => {
    expect(MAPS_SCREEN.sheetHeaderHeight).toBe(40);
    expect(MAPS_SCREEN.selectionOffset).toBe(20);
  });

  it("keeps the attribution band a real, non-trivial strip (Google's logo and terms need it)", () => {
    expect(MAPS_SCREEN.attributionBand).toBeGreaterThanOrEqual(40);
    expect(MAPS_SCREEN.attributionBand).toBeLessThan(MAPS_SCREEN.mapHeight);
  });

  it("keeps the fit padding clear of the bar, chips and attribution band", () => {
    const { fitPadding } = MAPS_SCREEN;
    // The padding places a pin's tip; its body, grown when selected, must still clear the bar above it.
    expect(fitPadding.top - SELECTED_PIN_HEIGHT).toBeGreaterThanOrEqual(MAPS_SCREEN.chipsTop + MAPS_SCREEN.chipHeight);
    expect(fitPadding.bottom).toBeGreaterThan(MAPS_SCREEN.attributionBand);
  });

  it("keeps the sketch map's pin tips below the chips and above the attribution band", () => {
    const { sketchPadding, mapHeight, chipsTop, chipHeight, attributionBand } = MAPS_SCREEN;
    expect(sketchPadding.top - SELECTED_PIN_HEIGHT).toBeGreaterThanOrEqual(chipsTop + chipHeight);
    expect(sketchPadding.bottom).toBeGreaterThanOrEqual(attributionBand);
    expect(mapHeight - sketchPadding.bottom).toBeLessThanOrEqual(mapHeight - attributionBand);
    expect(sketchPadding.left + sketchPadding.right).toBeLessThan(SCREEN.width);
  });

  it("leaves a visible list area in the sheet after its header and the home-indicator pad", () => {
    const visible = MAPS_SCREEN.sheetHeight - MAPS_SCREEN.sheetHeaderHeight - MAPS_SCREEN.sheetBottomPad;
    expect(visible).toBeGreaterThan(56); // at least one 56px row
  });

  it("centres a selected pin inside the band left free by the bar", () => {
    const freeTop = MAPS_SCREEN.chipsTop + MAPS_SCREEN.chipHeight;
    const freeBottom = MAPS_SCREEN.mapHeight - MAPS_SCREEN.attributionBand;
    const target = MAPS_SCREEN.mapHeight / 2 + MAPS_SCREEN.selectionOffset;
    expect(target).toBeGreaterThan(freeTop);
    expect(target).toBeLessThan(freeBottom);
  });

});

describe("Maps dock wiring", () => {
  it("is the third dock icon, with a tap id that exists in the tap targets", () => {
    expect(MAPS_DOCK_INDEX).toBe(2);
    expect(MAPS_TAP_ID).toBe(dockTapId(MAPS_DOCK_INDEX));
    expect(buildTapTargets().some((t) => t.id === MAPS_TAP_ID)).toBe(true);
    expect(MAPS_DOCK_INDEX).toBeLessThan(TAP_DOCK.count);
  });

  it("puts Roboto first in the font stack, with generic fallbacks", () => {
    expect(MAPS_FONT_STACK).toMatch(/^var\(--font-maps\), Roboto/);
    expect(MAPS_FONT_STACK).toMatch(/sans-serif$/);
  });
});
