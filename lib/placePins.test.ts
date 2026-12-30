import { describe, expect, it } from "vitest";
import { asFake, fakeDocument } from "@/lib/__fixtures__/fakeDom";
import { PIN_COLORS, PIN_GLYPHS, PIN_HEIGHT, PIN_WIDTH, buildPinElement, glyphSvg, pinOrigin, setPinSelected } from "@/lib/placePins";
import type { Place, PlaceCategory } from "@/types/places";

const CATEGORIES: PlaceCategory[] = ["coop", "school", "living"];

function place(overrides: Partial<Place> = {}): Place {
  return { id: "a", name: "A", category: "coop", city: "C", lat: 1, lng: 2, role: "r", period: "p", precision: "office", ...overrides };
}

function luminance(hex: string): number {
  const channel = (offset: number) => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

describe("pin artwork", () => {
  it("uses the decided category colours", () => {
    expect(PIN_COLORS).toEqual({ coop: "#1967d2", school: "#b06000", living: "#0b8043" });
  });

  it.each(CATEGORIES)("keeps a white glyph at least 3:1 on the %s fill", (category) => {
    expect(1.05 / (luminance(PIN_COLORS[category]) + 0.05)).toBeGreaterThanOrEqual(3);
  });

  it("gives each category a distinct glyph, so colour is never the only signal", () => {
    expect(new Set(CATEGORIES.map((c) => PIN_GLYPHS[c].join("|"))).size).toBe(3);
  });

  it.each(CATEGORIES)("renders a well-formed white glyph svg for %s", (category) => {
    const svg = glyphSvg(category, 14);
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(svg.endsWith("</svg>")).toBe(true);
    expect(svg).toContain('width="14"');
    expect(svg).toContain('stroke="#fff"');
    expect(svg.match(/<path/g)).toHaveLength(PIN_GLYPHS[category].length);
    expect(svg).not.toMatch(/undefined|NaN|<script|on\w+=/i);
  });
});

describe("pin box", () => {
  it("is 28x34, so the 10x7 tail's tip is the bottom centre", () => {
    expect([PIN_WIDTH, PIN_HEIGHT]).toEqual([28, 34]);
  });
});

describe("pinOrigin", () => {
  it("puts the bottom centre of the pin's box on the point", () => {
    expect(pinOrigin(100, 200)).toEqual({ left: 100 - PIN_WIDTH / 2, top: 200 - PIN_HEIGHT });
  });

  it("rounds to whole pixels", () => {
    expect(pinOrigin(100.4, 200.6)).toEqual({ left: 86, top: 167 });
  });
});

describe("buildPinElement", () => {
  const options = { title: "Amazon, Co-op, Vancouver, BC", selected: false };

  it("is a focusable button named by the title", () => {
    const el = asFake(buildPinElement(fakeDocument(), place(), options));
    expect(el.tag).toBe("button");
    expect(el.getAttribute("type")).toBe("button");
    expect(el.getAttribute("aria-label")).toBe(options.title);
    expect(el.getAttribute("tabindex")).toBeNull();
  });

  it("shows the logo in the coin, as a decorative image, when the place has one", () => {
    const el = asFake(buildPinElement(fakeDocument(), place({ logo: "/phone/linkedin/amazon.png" }), options));
    const coin = el.children.find((c) => c.className.includes("__coin"))!;
    const img = coin.children[0]!;
    expect(img.tag).toBe("img");
    expect(img.getAttribute("src")).toBe("/phone/linkedin/amazon.png");
    expect(img.getAttribute("alt")).toBe("");
    expect(coin.innerHTML).toBe("");
    expect(el.getAttribute("data-logo")).toBe("true");
  });

  it("shows the white category glyph on a filled coin when there is no logo", () => {
    const el = asFake(buildPinElement(fakeDocument(), place({ category: "living" }), options));
    const coin = el.children.find((c) => c.className.includes("__coin"))!;
    expect(coin.children).toHaveLength(0);
    expect(coin.innerHTML).toBe(glyphSvg("living", 14));
    expect(el.getAttribute("data-logo")).toBe("false");
    expect(el.style["--pin-color"]).toBe(PIN_COLORS.living);
  });

  it("carries the category colour for a logo-less coin, and a tail", () => {
    const el = asFake(buildPinElement(fakeDocument(), place({ category: "school", logo: "/phone/linkedin/uwaterloo.png" }), options));
    expect(el.style["--pin-color"]).toBe("#b06000");
    expect(el.getAttribute("data-category")).toBe("school");
    expect(el.children.some((c) => c.className.includes("__tail"))).toBe(true);
  });

  it("is positioned absolutely, for the overlay to place", () => {
    expect(asFake(buildPinElement(fakeDocument(), place(), options)).style.position).toBe("absolute");
  });

  it("marks the selected state and updates it in place", () => {
    const el = asFake(buildPinElement(fakeDocument(), place(), { ...options, selected: true }));
    expect(el.getAttribute("data-selected")).toBe("true");
    expect(el.getAttribute("aria-pressed")).toBe("true");
    setPinSelected(el as unknown as HTMLElement, false);
    expect(el.getAttribute("data-selected")).toBe("false");
    expect(el.getAttribute("aria-pressed")).toBe("false");
  });
});
