import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LockClock } from "./LockClock";

describe("LockClock", () => {
  it("draws nothing before the time is known", () => {
    expect(renderToStaticMarkup(<LockClock text="" />)).toBe("");
  });

  it("draws nothing for a time it has no numerals for, instead of throwing", () => {
    expect(renderToStaticMarkup(<LockClock text="10:57 PM" />)).toBe("");
  });

  it("is decoration: hidden from assistive tech, with no text of its own", () => {
    const html = renderToStaticMarkup(<LockClock text="10:57" />);
    expect(html).toMatch(/^<svg[^>]*aria-hidden="true"/);
    expect(html).not.toContain("<text");
  });

  it("paints through masks whose ids are unique and all referenced ids exist", () => {
    const html = renderToStaticMarkup(
      <>
        <LockClock text="10:57" />
        <LockClock text="9:41" />
      </>,
    );
    const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(ids.length);
    for (const [, ref] of html.matchAll(/url\(#([^)]+)\)/g)) expect(ids).toContain(ref);
  });

  it("bends a copy of the wallpaper through the numerals' shape, in one filter", () => {
    const html = renderToStaticMarkup(<LockClock text="10:57" />);
    const image = /<feImage href="data:image\/svg\+xml,([^"]+)"/.exec(html);
    expect(image).not.toBeNull();
    const svg = decodeURIComponent(image?.[1] ?? "");
    // Four digit strokes, the flag of the 1 and the colon's two dots.
    expect(svg.match(/<path /g)).toHaveLength(5);
    expect(svg.match(/<circle /g)).toHaveLength(2);
    expect(html).toContain("<feDisplacementMap");
    // Lengths are in user units only, so the glass looks the same on any display density.
    expect(html).not.toContain("<feConvolveMatrix");
    expect(html).not.toContain("<feSpecularLighting");
    // The wallpaper is drawn inside the filtered group, so no backdrop is read.
    expect(html).toMatch(/<g filter="url\(#[^)]+\)"><g transform="scale\(\d+\)">/);
  });

  it("runs the filter only over the band the numerals are in", () => {
    const html = renderToStaticMarkup(<LockClock text="10:57" />);
    const region = /<filter[^>]* y="(\d+)"[^>]* height="(\d+)"/.exec(html);
    const viewBoxHeight = Number(/viewBox="0 0 \d+ (\d+)"/.exec(html)?.[1]);
    expect(region).not.toBeNull();
    expect(Number(region?.[1])).toBeGreaterThan(0);
    expect(Number(region?.[1]) + Number(region?.[2])).toBeLessThan(viewBoxHeight);
  });

  it("runs the filter in a finer space than the screen and asks for the shape at that size", () => {
    const html = renderToStaticMarkup(<LockClock text="10:57" />);
    const viewBox = /viewBox="0 0 (\d+) (\d+)" width="300" height="650"/.exec(html);
    expect(viewBox).not.toBeNull();
    const [w, h] = [Number(viewBox?.[1]), Number(viewBox?.[2])];
    expect(w / 300).toBe(h / 650);
    expect(w).toBeGreaterThan(300);
    const svg = decodeURIComponent(/<feImage href="data:image\/svg\+xml,([^"]+)"/.exec(html)?.[1] ?? "");
    expect(svg).toContain(`width="${w}" height="${h}"`);
  });
  it("shades each stroke like a glass rod and lights it from the top left", () => {
    const html = renderToStaticMarkup(<LockClock text="10:57" />);
    // Roundness: the blurred shape through a lookup table, multiplied over the glass.
    expect(html).toMatch(/<feFuncR type="table" tableValues="[\d. ]+"/);
    expect(html).toContain('mode="multiply"');
    // Dark parts of the wallpaper come up through a gamma curve, and a pale base keeps it light.
    expect(html).toMatch(/<feFuncR type="gamma"/);
    expect(html).toContain('operator="arithmetic"');
    for (const layer of ["shade", "streak", "rim", "outline", "shadow"]) expect(html).toContain(`<feMergeNode in="${layer}"`);
  });
});
