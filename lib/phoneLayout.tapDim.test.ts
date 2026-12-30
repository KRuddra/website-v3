import { describe, expect, it } from "vitest";
import { HOME_WALLPAPER_BACKGROUND, HOME_WALLPAPER_GRADIENT, SCREEN, buildTapTargets, tapDimClipPath } from "./phoneLayout";

const targets = buildTapTargets();
const screenTargets = targets.filter((t) => t.zone === "screen");
const dockTargets = targets.filter((t) => t.zone === "dock");

function rectCount(path: string): number {
  return (path.match(/M/g) ?? []).length;
}

describe("Home Screen wallpaper", () => {
  it("is a plain gradient, with no image to load", () => {
    expect(HOME_WALLPAPER_GRADIENT).toMatch(/^linear-gradient\(/);
    expect(HOME_WALLPAPER_BACKGROUND).not.toContain("url(");
  });

  it("is drawn at exactly the screen's size from its top-left corner, over its middle tone", () => {
    expect(HOME_WALLPAPER_BACKGROUND).toContain(`${HOME_WALLPAPER_GRADIENT} 0 0 / ${SCREEN.width}px ${SCREEN.height}px no-repeat`);
    expect(HOME_WALLPAPER_BACKGROUND).toMatch(/#[0-9a-f]{6}$/i);
    expect(HOME_WALLPAPER_GRADIENT).toContain(HOME_WALLPAPER_BACKGROUND.slice(-7));
  });
});

describe("tapDimClipPath", () => {
  it("covers every region of the zone when none of them is hovered", () => {
    expect(rectCount(tapDimClipPath(targets, "screen", ""))).toBe(screenTargets.length);
    expect(rectCount(tapDimClipPath(targets, "dock", ""))).toBe(dockTargets.length);
  });

  it("leaves the hovered region clear by drawing it with no size", () => {
    const hovered = screenTargets[1];
    const path = tapDimClipPath(targets, "screen", hovered.id);
    expect(path).toContain(`M${hovered.rect.x} ${hovered.rect.y}h0v0h0Z`);
    expect(path).not.toContain(`M${hovered.rect.x} ${hovered.rect.y}h${hovered.rect.width}`);
  });

  it("gives every outline of a zone the same commands, so the browser can transition between them", () => {
    const shape = (path: string) => path.replace(/-?\d+(\.\d+)?/g, "n");
    const rest = shape(tapDimClipPath(targets, "screen", ""));
    for (const target of screenTargets) expect(shape(tapDimClipPath(targets, "screen", target.id))).toBe(rest);
  });

  it("leaves the other zone whole while a region of this one is hovered", () => {
    expect(rectCount(tapDimClipPath(targets, "dock", screenTargets[0].id))).toBe(dockTargets.length);
  });

  it("draws each region as a closed rectangle in screen px", () => {
    const [first] = screenTargets;
    const { x, y, width, height } = first.rect;
    expect(tapDimClipPath(targets, "screen", "")).toContain(`M${x} ${y}h${width}v${height}h${-width}Z`);
  });

  it("is still a valid, empty shape when nothing is left to dim", () => {
    expect(tapDimClipPath([], "dock", "")).toBe('path("M0 0Z")');
  });
});
