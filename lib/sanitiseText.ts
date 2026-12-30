// Shared by the Spotify and weather modules (track and city text from outside the app).

// Characters compared by code point (not regex escapes) so the source stays plain ASCII.
const LINE_BREAKS = new Set([0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x85, 0x2028, 0x2029]);
const SOFT_HYPHEN = 0xad;
const BYTE_ORDER_MARK = 0xfeff;
// C0/C1 controls, zero-width, directional marks and bidi embeddings/overrides/isolates, word joiners.
const INVISIBLE_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0x00, 0x1f],
  [0x7f, 0x9f],
  [0x200b, 0x200f],
  [0x202a, 0x202e],
  [0x2060, 0x2064],
  [0x2066, 0x2069],
];
const WHITESPACE_RUNS = /\s+/g;

function isInvisible(codePoint: number): boolean {
  if (codePoint === SOFT_HYPHEN || codePoint === BYTE_ORDER_MARK) return true;
  return INVISIBLE_RANGES.some(([from, to]) => codePoint >= from && codePoint <= to);
}

/** Line breaks become spaces; other control and zero-width characters are removed. */
function stripInvisibles(text: string): string {
  let out = "";
  for (const char of text) {
    const codePoint = char.codePointAt(0) ?? 0;
    if (LINE_BREAKS.has(codePoint)) out += " ";
    else if (!isInvisible(codePoint)) out += char;
  }
  return out;
}

/** NFC, strips control and zero-width characters, collapses whitespace, trims. */
export function sanitiseText(raw: string): string {
  return stripInvisibles(raw.normalize("NFC")).replace(WHITESPACE_RUNS, " ").trim();
}
