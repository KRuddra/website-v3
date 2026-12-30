import { describe, expect, it } from "vitest";
import { sanitiseText } from "@/lib/sanitiseText";

// Invisible characters are built from code points so this file stays plain ASCII
// (an editor hook once rewrote \uXXXX escapes into literal characters and broke the source).
const ch = (...codePoints: number[]): string => String.fromCodePoint(...codePoints);

describe("sanitiseText", () => {
  it("leaves clean text alone", () => {
    expect(sanitiseText("Waterloo")).toBe("Waterloo");
    expect(sanitiseText("Sao Paulo")).toBe("Sao Paulo");
  });

  it("trims and collapses whitespace runs", () => {
    expect(sanitiseText("  a   b \t c  ")).toBe("a b c");
  });

  it("turns every line break into a space", () => {
    for (const code of [0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x85, 0x2028, 0x2029]) {
      expect(sanitiseText(`a${ch(code)}b`), code.toString(16)).toBe("a b");
    }
  });

  it("removes C0 and C1 controls", () => {
    for (const code of [0x00, 0x01, 0x1f, 0x7f, 0x80, 0x9f]) {
      expect(sanitiseText(`a${ch(code)}b`), code.toString(16)).toBe("ab");
    }
  });

  it("removes zero-width, directional, bidi and joiner characters, the soft hyphen and the BOM", () => {
    const invisible = [0xad, 0xfeff, 0x200b, 0x200c, 0x200d, 0x200e, 0x200f, 0x202a, 0x202e, 0x2060, 0x2064, 0x2066, 0x2069];
    for (const code of invisible) expect(sanitiseText(`a${ch(code)}b`), code.toString(16)).toBe("ab");
  });

  it("keeps characters just outside the removed ranges", () => {
    for (const code of [0xa0 + 1, 0x2010, 0x2065, 0x206a, 0x202f]) {
      expect(sanitiseText(`a${ch(code)}b`), code.toString(16)).toContain(ch(code).trim() === "" ? " " : ch(code));
    }
  });

  it("normalises to NFC", () => {
    expect(sanitiseText(`e${ch(0x301)}`)).toBe(ch(0xe9));
  });

  it("keeps astral characters whole", () => {
    expect(sanitiseText(`a ${ch(0x1f3b5)} b`)).toBe(`a ${ch(0x1f3b5)} b`);
  });

  it("returns an empty string for text that is only invisible", () => {
    expect(sanitiseText(`${ch(0x200b)} ${ch(0x0a)}${ch(0xfeff)}`)).toBe("");
  });

  it("is idempotent", () => {
    const once = sanitiseText(`  Zo${ch(0x200b)}e\n\tT${ch(0x301)}  `);
    expect(sanitiseText(once)).toBe(once);
  });
});
