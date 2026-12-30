import type { Place, PlaceCategory } from "@/types/places";

/**
 * Fill of a place's pin coin and row tile when it has no logo (the pin's rim is white, and blue when selected).
 * White on each is at least 4.6:1 (the glyph needs 3:1).
 */
export const PIN_COLORS: Record<PlaceCategory, string> = {
  coop: "#1967d2",
  school: "#b06000",
  living: "#0b8043",
};

/**
 * Glyph strokes on a 24 grid, drawn here so no third-party artwork is used. Each category has its
 * own shape (briefcase, graduation cap, house), so colour is never the only signal.
 */
export const PIN_GLYPHS: Record<PlaceCategory, readonly string[]> = {
  coop: [
    "M6 8h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2z",
    "M9 8V6.5A1.5 1.5 0 0 1 10.5 5h3A1.5 1.5 0 0 1 15 6.5V8",
    "M4 13h16",
  ],
  school: ["M2 9l10-5 10 5-10 5z", "M6 11.5V16c0 1.5 3 3 6 3s6-1.5 6-3v-4.5", "M22 9v5"],
  living: ["M4 11l8-7 8 7", "M6 10v9h12v-9", "M10 19v-5h4v5"],
};

/** The pin's box: a 28px coin with a tail under it. The tail's tip is the bottom centre of the box. */
export const PIN_WIDTH = 28;
export const PIN_HEIGHT = 34;
/** How much the selected pin grows from its tip. Keep in step with mapPin.css. */
export const PIN_SELECTED_SCALE = 1.35;

/** Class names shared with components/phone/maps/mapPin.css, which draws the pin. */
export const PIN_CLASS = "phone-map-pin";
export const PIN_COIN_CLASS = "phone-map-pin__coin";
export const PIN_LOGO_CLASS = "phone-map-pin__logo";
export const PIN_TAIL_CLASS = "phone-map-pin__tail";

export const PIN_GLYPH_SIZE = 14;
const GLYPH_STROKE_WIDTH = 2.25;

/** The category glyph as a standalone white SVG. Built only from constants above, never from user input. */
export function glyphSvg(category: PlaceCategory, size: number): string {
  const paths = PIN_GLYPHS[category].map((d) => `<path d="${d}"/>`).join("");
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="${size}" height="${size}" ` +
    `fill="none" stroke="#fff" stroke-width="${GLYPH_STROKE_WIDTH}" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`
  );
}

/** Where the pin's box goes so its tail tip is on the point: half the width left, the whole height up. */
export function pinOrigin(x: number, y: number): { left: number; top: number } {
  // Whole pixels keep the logo and ring crisp; the tip is then within half a pixel of the point.
  return { left: Math.round(x - PIN_WIDTH / 2), top: Math.round(y - PIN_HEIGHT) };
}

export interface PinElementOptions {
  /** The pin's accessible name. */
  title: string;
  selected: boolean;
}

/**
 * The pin as a real button: its coin holds the place's logo, or the category glyph on a filled coin.
 * `doc` is injected so this can be tested without a DOM. Styling lives in mapPin.css.
 */
export function buildPinElement(doc: Document, place: Place, options: PinElementOptions): HTMLElement {
  const button = doc.createElement("button");
  button.className = PIN_CLASS;
  button.setAttribute("type", "button");
  button.setAttribute("aria-label", options.title);
  button.setAttribute("data-category", place.category);
  button.setAttribute("data-logo", String(place.logo !== undefined));
  button.style.setProperty("--pin-color", PIN_COLORS[place.category]);
  // The overlay layer is a plain positioned pane: left/top are set on every draw.
  button.style.position = "absolute";

  const coin = doc.createElement("span");
  coin.className = PIN_COIN_CLASS;
  if (place.logo !== undefined) {
    const logo = doc.createElement("img");
    logo.className = PIN_LOGO_CLASS;
    logo.setAttribute("src", place.logo);
    // Decorative: the button's name already says which place this is.
    logo.setAttribute("alt", "");
    logo.setAttribute("draggable", "false");
    coin.appendChild(logo);
  } else {
    coin.innerHTML = glyphSvg(place.category, PIN_GLYPH_SIZE);
  }
  const tail = doc.createElement("span");
  tail.className = PIN_TAIL_CLASS;
  button.appendChild(tail);
  button.appendChild(coin);

  setPinSelected(button, options.selected);
  return button;
}

/** Selection is plain attributes: the stylesheet scales the pin, and assistive tech hears the pressed state. */
export function setPinSelected(element: HTMLElement, selected: boolean): void {
  element.setAttribute("data-selected", String(selected));
  element.setAttribute("aria-pressed", String(selected));
}
