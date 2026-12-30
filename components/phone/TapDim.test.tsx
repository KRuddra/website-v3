import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TapDim } from "@/components/phone/TapDim";
import { TapTargets } from "@/components/phone/TapTargets";
import { HOME_WALLPAPER_GRADIENT, buildTapTargets } from "@/lib/phoneLayout";

describe("TapDim", () => {
  const html = renderToStaticMarkup(<TapDim />).replaceAll("&quot;", '"').replaceAll("&gt;", ">");
  const targets = buildTapTargets();

  it("draws one hidden layer per zone, each the screen's wallpaper", () => {
    const layers = html.match(/<span[^>]*data-zone="(screen|dock)"[^>]*>/g) ?? [];
    expect(layers).toHaveLength(2);
    for (const layer of layers) {
      expect(layer).toContain('aria-hidden="true"');
      expect(layer).toContain(HOME_WALLPAPER_GRADIENT);
    }
  });

  it("adds the dock's glass over the wallpaper in the dock layer only", () => {
    const dock = html.match(/<span[^>]*data-zone="dock"[^>]*>/)?.[0] ?? "";
    const screen = html.match(/<span[^>]*data-zone="screen"[^>]*>/)?.[0] ?? "";
    // The wallpaper is itself one gradient; the dock layer has the glass as a second, in front.
    expect(screen.split("linear-gradient(")).toHaveLength(2);
    expect(dock.split("linear-gradient(")).toHaveLength(3);
    expect(dock.indexOf("linear-gradient(")).toBeLessThan(dock.indexOf(HOME_WALLPAPER_GRADIENT));
  });

  it("has a cut-out rule for every hover region, in both zones", () => {
    for (const target of targets) {
      expect(html.split(`[data-tap-id="${target.id}"]:hover`).length - 1, target.id).toBe(2);
    }
  });

  it("matches the ids the hover regions carry", () => {
    const regions = renderToStaticMarkup(<TapTargets />);
    for (const target of targets) expect(regions).toContain(`data-tap-id="${target.id}"`);
  });
});
