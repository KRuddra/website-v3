/**
 * The Lock Screen clock's numerals: tall, narrow, one even stroke, drawn here as centre lines
 * (an original set in the spirit of the owner's lock screen, not a copy of a typeface). The
 * component strokes them in layers to get the metal look: components/phone/lock/LockClock.tsx.
 *
 * Centre-line units are screen px. A glyph's centre line spans x 0..CENTRE_W and y 0..CENTRE_H;
 * the stroke adds STROKE / 2 on every side.
 */

export const STROKE = 17;
/** Centre-line width and height of a full-width digit. */
export const CENTRE_W = 39;
export const CENTRE_H = 220;
/** Radius of the arches: half the width, so a zero's ends are full half-circles. */
const R = CENTRE_W / 2;
/** Top of the lower bowl of 5 and 6, and the waist of 3 and 8. */
const MID = 99.5;
const RIGHT = CENTRE_W;
const FOOT = CENTRE_H;
/** How far a flat bar runs past the centre line on the right: it stops just short of the outer edge. */
const BAR_END = RIGHT + 6;

/** The 7 is wider than the other digits, so its top bar reads as long; the bar starts at the outer edge. */
const SEVEN_W = 46;
/** Where the 7's diagonal lands: about a quarter of the way across, as in San Francisco. */
const SEVEN_FOOT = 11;

/** Space between glyphs, edge to edge. */
export const GLYPH_GAP = 9;
/** Top of the digits' outer edge and the width they are centred in, in screen px. */
export const CLOCK_TOP = 88;
export const CLOCK_SCREEN_WIDTH = 300;

/** Raised when the clock text holds something other than digits and a colon. */
export class LockDigitError extends Error {
  constructor(character: string) {
    super(`The lock clock cannot draw "${character}"`);
    this.name = "LockDigitError";
  }
}

interface Glyph {
  /** Centre-line width; the outer width is this plus STROKE. */
  width: number;
  /** Stroked centre lines. Empty for the colon, which is two dots. */
  path: string;
  /** A filled outline drawn at its true edge, for a part that is not an even stroke (the flag of the 1). */
  fill?: string;
  /** Filled dots, as centre points. */
  dots?: ReadonlyArray<{ x: number; y: number }>;
}

const arc = (x: number, y: number, sweep: 0 | 1): string => `A${R} ${R} 0 0 ${sweep} ${x} ${y}`;

const COLON_WIDTH = 3;
const DOT_RADIUS = 10;
/** The stem of the 1 sits this far right of the flag's tip. */
const ONE_STEM = 19;
const HALF = STROKE / 2;

const GLYPHS: Readonly<Record<string, Glyph>> = {
  "0": { width: CENTRE_W, path: `M${R} 0${arc(RIGHT, R, 1)}V${FOOT - R}${arc(0, FOOT - R, 1)}V${R}${arc(R, 0, 1)}Z` },
  // A plain stem, with a flag that leaves its top corner and is cut off vertically.
  "1": { width: ONE_STEM, path: `M${ONE_STEM} ${-HALF}V${FOOT}`, fill: `M${ONE_STEM - HALF + 0.5} ${-HALF}L${-HALF} 8V24.5L${ONE_STEM - HALF + 0.5} 9Z` },
  "2": { width: CENTRE_W, path: `M0 46V${R}${arc(RIGHT, R, 1)}V50Q${RIGHT} 70 ${RIGHT - 5} 84L0 196V${FOOT}H${BAR_END}` },
  "3": {
    width: CENTRE_W,
    path: `M0 46V${R}${arc(RIGHT, R, 1)}V${MID - R}${arc(R, MID, 1)}H${R - 8}M${R} ${MID}${arc(RIGHT, MID + R, 1)}V${FOOT - R}${arc(0, FOOT - R, 1)}V${FOOT - R - 20}`,
  },
  "4": { width: CENTRE_W, path: `M${RIGHT - 8} ${FOOT}V${-HALF}M${RIGHT - 8} 0L0 164V172H${BAR_END}` },
  // The stem runs on a little below where the bowl's arch springs from it, as a spur.
  "5": {
    width: CENTRE_W,
    path: `M${BAR_END} 0H0V${MID + R + 25}M0 ${MID + R}${arc(RIGHT, MID + R, 1)}V${FOOT - R}${arc(0, FOOT - R, 1)}V${FOOT - R - 20}`,
  },
  "6": { width: CENTRE_W, path: `M${RIGHT} 46V${R}${arc(0, R, 0)}V${FOOT - R}${arc(RIGHT, FOOT - R, 0)}V${MID + R}${arc(0, MID + R, 0)}` },
  // A long flat bar across the top, from the outer edge, and one straight diagonal from its right
  // end down to the foot, as in San Francisco: no arch and no curve.
  "7": { width: SEVEN_W, path: `M${-HALF} 0H${SEVEN_W}L${SEVEN_FOOT} ${FOOT}` },
  "8": {
    width: CENTRE_W,
    path: `M${R} 0${arc(RIGHT, R, 1)}V${MID - R}${arc(0, MID - R, 1)}V${R}${arc(R, 0, 1)}ZM${R} ${MID}${arc(RIGHT, MID + R, 1)}V${FOOT - R}${arc(0, FOOT - R, 1)}V${MID + R}${arc(R, MID, 1)}Z`,
  },
  "9": { width: CENTRE_W, path: `M0 ${FOOT - 46}V${FOOT - R}${arc(RIGHT, FOOT - R, 0)}V${R}${arc(0, R, 0)}V${FOOT - MID - R}${arc(RIGHT, FOOT - MID - R, 0)}` },
  ":": { width: COLON_WIDTH, path: "", dots: [{ x: COLON_WIDTH / 2, y: 69.5 }, { x: COLON_WIDTH / 2, y: 182 }] },
};

export interface PlacedGlyph {
  character: string;
  /** Left of the centre line, in screen px. */
  x: number;
  path: string;
  /** Empty when the glyph has no filled part. */
  fill: string;
  dots: ReadonlyArray<{ x: number; y: number }>;
}

export interface ClockLayout {
  glyphs: PlacedGlyph[];
  /** Outer left and right edges of the whole clock, for gradients that run across it. */
  left: number;
  right: number;
  dotRadius: number;
}

function glyphFor(character: string): Glyph {
  const glyph = GLYPHS[character];
  if (!glyph) throw new LockDigitError(character);
  return glyph;
}

/** Lays "10:57" out left to right, centred in the screen. Throws `LockDigitError` on any other character. */
export function layoutClock(text: string): ClockLayout {
  const glyphs = [...text].map((character) => ({ character, glyph: glyphFor(character) }));
  const outer = glyphs.reduce((sum, { glyph }) => sum + glyph.width + STROKE, 0) + GLYPH_GAP * Math.max(0, glyphs.length - 1);
  const left = (CLOCK_SCREEN_WIDTH - outer) / 2;
  let cursor = left;
  const placed = glyphs.map(({ character, glyph }) => {
    const x = cursor + STROKE / 2;
    cursor += glyph.width + STROKE + GLYPH_GAP;
    return { character, x, path: glyph.path, fill: glyph.fill ?? "", dots: glyph.dots ?? [] };
  });
  return { glyphs: placed, left, right: left + outer, dotRadius: DOT_RADIUS };
}

/**
 * The whole clock as a standalone SVG (white numerals on nothing, 300 x 650), for use as a CSS
 * mask image: the glass behind the numerals is an HTML element cut to this shape. The blur-then-
 * sharpen filter eases the square ends and corners, as the drawn layers do. `pixelScale` sets
 * the image's own pixel size: an SVG filter rasterises an image at that size, so the glass clock
 * asks for 4x to keep its edges crisp on high-density screens.
 */
export function clockShapeSvg(layout: ClockLayout, pixelScale = 1): string {
  const glyphs = layout.glyphs
    .map((glyph) => {
      const fill = glyph.fill === "" ? "" : `<path d="${glyph.fill}" fill="#fff" stroke="none"/>`;
      const stroke = glyph.path === "" ? "" : `<path d="${glyph.path}"/>`;
      const dots = glyph.dots.map((dot) => `<circle cx="${dot.x}" cy="${dot.y}" r="${layout.dotRadius}" fill="#fff" stroke="none"/>`).join("");
      return `<g transform="translate(${glyph.x} ${CLOCK_TOP + STROKE / 2})">${fill}${stroke}${dots}</g>`;
    })
    .join("");
  const ease =
    '<filter id="e" x="0" y="0" width="300" height="650" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">' +
    '<feGaussianBlur stdDeviation="1.1"/><feComponentTransfer><feFuncA type="linear" slope="14" intercept="-6.5"/></feComponentTransfer></filter>';
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CLOCK_SCREEN_WIDTH} 650" width="${CLOCK_SCREEN_WIDTH * pixelScale}" height="${650 * pixelScale}">${ease}` +
    `<g filter="url(#e)" fill="none" stroke="#fff" stroke-width="${STROKE}" stroke-linejoin="miter" stroke-miterlimit="3" stroke-linecap="butt">${glyphs}</g></svg>`
  );
}
