import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { TapTargets } from "@/components/phone/TapTargets";
import { MAPS_TAP_ID, buildTapTargets } from "@/lib/phoneLayout";
import { MapsApp } from "./MapsApp";

// next/font/google only works inside the Next compiler, so stand in for it here.
vi.mock("next/font/google", () => ({
  Roboto: () => ({ className: "roboto", variable: "roboto-variable", style: { fontFamily: "Roboto" } }),
}));

const KEY = "AIzaSy-test-key-do-not-leak";

describe("MapsApp (closed)", () => {
  const html = renderToStaticMarkup(<MapsApp mapsApiKey={KEY} mapId="MAPID123" />);

  it("renders the dock button with its accessible name and collapsed dialog state", () => {
    expect(html).toMatch(/<button[^>]*aria-label="Open Maps"/);
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain('aria-expanded="false"');
  });

  it("renders only that one button: no screen, no map, no list", () => {
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(html).not.toContain("data-maps-screen");
    expect(html).not.toContain('role="dialog"');
    expect(html).not.toContain("Where I");
    expect(html).not.toMatch(/Amazon|Waterloo|Toronto/);
  });

  it("puts no script tag, Google URL, key or map id in the markup", () => {
    expect(html).not.toContain("<script");
    expect(html).not.toMatch(/googleapis|google\.com/i);
    expect(html).not.toContain(KEY);
    expect(html).not.toContain("MAPID123");
  });

  it("renders the same closed markup without a key", () => {
    const without = renderToStaticMarkup(<MapsApp mapsApiKey={undefined} mapId={undefined} />);
    expect(without).toBe(html);
  });
});

describe("TapTargets with the Maps icon skipped", () => {
  it("renders one span fewer, so the dock icon's hover region is not doubled", () => {
    const all = renderToStaticMarkup(<TapTargets />).split("<span").length - 1;
    const skipped = renderToStaticMarkup(<TapTargets skipIds={[MAPS_TAP_ID]} />).split("<span").length - 1;
    expect(all).toBe(buildTapTargets().length);
    expect(skipped).toBe(all - 1);
  });
});

describe("Maps sources", () => {
  const dir = join(process.cwd(), "components", "phone", "maps");
  const sources = readdirSync(dir)
    .filter((f) => /\.(tsx?|css)$/.test(f) && !f.includes(".test."))
    .map((f) => ({ file: f, src: readFileSync(join(dir, f), "utf8") }));

  it("finds the sources", () => {
    expect(sources.length).toBeGreaterThanOrEqual(10);
  });

  it.each(sources.map((s) => [s.file, s.src] as const))("%s reads no process.env and sets no dangerous HTML", (_file, src) => {
    expect(src).not.toContain("process.env");
    expect(src).not.toContain("dangerouslySetInnerHTML");
  });

  it("only MapCanvas and the loader contact Google: no other maps file mentions the API host or window.google", () => {
    for (const { file, src } of sources.filter((s) => s.file !== "MapCanvas.tsx")) {
      expect(src, file).not.toMatch(/maps\.googleapis|window\.google|google\.maps/);
    }
  });

  it("MapCanvas does not touch window or document at module level (importing it must be harmless)", () => {
    const canvas = sources.find((s) => s.file === "MapCanvas.tsx")!.src;
    const topLevel = canvas.split("\n").filter((line) => /^(const|let|var)\b/.test(line));
    for (const line of topLevel) expect(line).not.toMatch(/\b(window|document)\b/);
  });
});
