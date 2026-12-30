import { describe, expect, it } from "vitest";
import { DEFAULT_LOCATION, parseCity, parseCountry, parseVisitorLocation, roundCoordinate } from "@/lib/geo";

const VALID = {
  "x-vercel-ip-city": "Tokyo",
  "x-vercel-ip-latitude": "35.6762",
  "x-vercel-ip-longitude": "139.6503",
  "x-vercel-ip-country": "JP",
};

const headers = (overrides: Record<string, string | null> = {}): Headers => {
  const merged: Record<string, string | null> = { ...VALID, ...overrides };
  const h = new Headers();
  for (const [name, value] of Object.entries(merged)) if (value !== null) h.set(name, value);
  return h;
};

describe("parseVisitorLocation", () => {
  it("accepts five valid headers and rounds the coordinates", () => {
    expect(parseVisitorLocation(headers())).toStrictEqual({
      city: "Tokyo",
      latitude: 35.7,
      longitude: 139.7,
      country: "JP",
      source: "headers",
    });
  });

  it("returns null with no headers at all", () => {
    expect(parseVisitorLocation(new Headers())).toBeNull();
  });

  it.each(Object.keys(VALID))("returns null when only %s is missing (all-or-nothing)", (name) => {
    expect(parseVisitorLocation(headers({ [name]: null }))).toBeNull();
  });

  it("does not read the timezone header", () => {
    const h = headers();
    h.set("x-vercel-ip-timezone", "<script>");
    expect(parseVisitorLocation(h)?.city).toBe("Tokyo");
  });

  it("exposes Waterloo, Canada as the default", () => {
    expect(DEFAULT_LOCATION).toStrictEqual({
      city: "Waterloo",
      latitude: 43.5,
      longitude: -80.5,
      country: "CA",
      source: "default",
    });
  });
});

describe("city", () => {
  it("decodes percent-encoded UTF-8", () => {
    expect(parseCity("S%C3%A3o%20Paulo")).toBe("São Paulo");
    expect(parseCity("Montr%C3%A9al")).toBe("Montréal");
  });

  it("keeps apostrophes, hyphens, periods and digits next to letters", () => {
    expect(parseCity("St.%20John's")).toBe("St. John's");
    expect(parseCity("Stratford-upon-Avon")).toBe("Stratford-upon-Avon");
    expect(parseCity("Zone%203")).toBe("Zone 3");
  });

  it("does not throw on a malformed escape and rejects it", () => {
    expect(parseCity("%E0%A4%A")).toBeNull();
    expect(parseCity("%")).toBeNull();
  });

  it("rejects a raw value over 200 characters but accepts exactly 200 letters (then truncates)", () => {
    expect(parseCity("a".repeat(201))).toBeNull();
    expect(parseCity("a".repeat(200))).toBe(`${"a".repeat(39)}…`);
  });

  it("truncates a 60 character name to 39 plus an ellipsis (40 code points)", () => {
    const result = parseCity("B".repeat(60));
    expect(Array.from(result ?? "")).toHaveLength(40);
    expect(result?.endsWith("…")).toBe(true);
  });

  it("leaves a 40 character name alone", () => {
    expect(parseCity("c".repeat(40))).toBe("c".repeat(40));
  });

  it.each([
    ["script text", "%3Cscript%3Ealert(1)%3C%2Fscript%3E"],
    ["raw angle brackets", "<b>x</b>"],
    ["quotes", "%22Tokyo%22"],
    ["ampersand", "A%26B"],
    ["digits only", "12345"],
    ["empty", ""],
    ["whitespace only", "%20%20"],
    ["only control characters", "%00%01%1F"],
    ["slash", "a%2Fb"],
  ])("rejects %s", (_label, raw) => {
    expect(parseCity(raw)).toBeNull();
  });

  it("strips control, zero-width and bidi characters", () => {
    expect(parseCity("To%00ky%E2%80%8Bo")).toBe("Tokyo");
    expect(parseCity("%E2%80%AETokyo%E2%80%AC")).toBe("Tokyo");
    expect(parseCity("%EF%BB%BFTokyo")).toBe("Tokyo");
  });

  it("collapses whitespace and trims", () => {
    expect(parseCity("%20%20New%20%20%09York%0A")).toBe("New York");
  });

  it("returns null for a null header", () => {
    expect(parseCity(null)).toBeNull();
  });
});

describe("coordinates", () => {
  it.each([
    ["latitude 91", { "x-vercel-ip-latitude": "91" }],
    ["latitude -91", { "x-vercel-ip-latitude": "-91" }],
    ["latitude 999", { "x-vercel-ip-latitude": "999" }],
    ["longitude -181", { "x-vercel-ip-longitude": "-181" }],
    ["longitude 181", { "x-vercel-ip-longitude": "181" }],
    ["latitude abc", { "x-vercel-ip-latitude": "abc" }],
    ["longitude abc", { "x-vercel-ip-longitude": "abc" }],
    ["latitude 1e3", { "x-vercel-ip-latitude": "1e3" }],
    ["latitude with comma", { "x-vercel-ip-latitude": "43.5,1" }],
    ["empty latitude", { "x-vercel-ip-latitude": "" }],
    ["NaN", { "x-vercel-ip-latitude": "NaN" }],
    ["Infinity", { "x-vercel-ip-longitude": "Infinity" }],
    ["hex", { "x-vercel-ip-latitude": "0x10" }],
    ["leading plus", { "x-vercel-ip-latitude": "+10" }],
    ["too many decimals", { "x-vercel-ip-latitude": "1.12345678901" }],
    ["0 and 0", { "x-vercel-ip-latitude": "0", "x-vercel-ip-longitude": "0" }],
    ["0.0 and 0.0", { "x-vercel-ip-latitude": "0.0", "x-vercel-ip-longitude": "0.0" }],
  ])("rejects %s and never throws", (_label, overrides) => {
    expect(parseVisitorLocation(headers(overrides))).toBeNull();
  });

  it("accepts the exact limits", () => {
    const loc = parseVisitorLocation(headers({ "x-vercel-ip-latitude": "-90", "x-vercel-ip-longitude": "180" }));
    expect(loc).toMatchObject({ latitude: -90, longitude: 180 });
  });

  it("accepts 0 for only one axis", () => {
    expect(parseVisitorLocation(headers({ "x-vercel-ip-latitude": "0" }))).toMatchObject({ latitude: 0 });
  });

  it("rounds 43.4643, -80.5204 to 43.5, -80.5", () => {
    const loc = parseVisitorLocation(
      headers({ "x-vercel-ip-latitude": "43.4643", "x-vercel-ip-longitude": "-80.5204" }),
    );
    expect(loc).toMatchObject({ latitude: 43.5, longitude: -80.5 });
  });

  it("normalises -0", () => {
    expect(Object.is(roundCoordinate(-0.04), 0)).toBe(true);
    expect(Object.is(roundCoordinate(-0), 0)).toBe(true);
    const loc = parseVisitorLocation(headers({ "x-vercel-ip-latitude": "-0.04" }));
    expect(Object.is(loc?.latitude, 0)).toBe(true);
  });

  it("rounds to one decimal", () => {
    expect(roundCoordinate(12.34)).toBe(12.3);
    expect(roundCoordinate(-12.36)).toBe(-12.4);
    expect(roundCoordinate(179.96)).toBe(180);
  });
});

describe("country", () => {
  it("upper-cases a lower-case two-letter code", () => {
    expect(parseCountry("us")).toBe("US");
    expect(parseVisitorLocation(headers({ "x-vercel-ip-country": "us" }))?.country).toBe("US");
  });

  it.each(["USA", "U", "", "U1", "<s", "U S", "é1"])("rejects %j", (raw) => {
    expect(parseCountry(raw)).toBeNull();
    expect(parseVisitorLocation(headers({ "x-vercel-ip-country": raw }))).toBeNull();
  });

  it("returns null for a null header", () => {
    expect(parseCountry(null)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Audit additions: hostile input, every header on its own, exact boundaries.
// ---------------------------------------------------------------------------

const HEADER_NAMES = Object.keys(VALID);

/**
 * A `Headers` stand-in that returns the exact string it was given. The real class refuses
 * NUL, CR/LF and anything above U+00FF, so it cannot carry every value a parser must survive.
 */
function rawHeaders(overrides: Record<string, string | null> = {}): Headers {
  const merged: Record<string, string | null> = { ...VALID, ...overrides };
  return { get: (name: string) => merged[name.toLowerCase()] ?? null } as unknown as Headers;
}
const VALID_ESCAPES = [
  "%C3%A9", // e acute
];

/** A location is acceptable only if every field obeys the contract's invariants. */
function expectCleanOrDefault(loc: ReturnType<typeof parseVisitorLocation>): void {
  if (loc === null) return;
  expect(loc.source).toBe("headers");
  expect(loc.city).toMatch(/^[\p{L}\p{M}\p{N} .'\u2019\u2026-]+$/u);
  expect(loc.city).toMatch(/\p{L}/u);
  expect(Array.from(loc.city).length).toBeLessThanOrEqual(40);
  expect(loc.city).toBe(loc.city.trim());
  expect(loc.city).not.toMatch(/\s{2,}/);
  expect(loc.country).toMatch(/^[A-Z]{2}$/);
  for (const value of [loc.latitude, loc.longitude]) {
    expect(Number.isFinite(value)).toBe(true);
    expect(Object.is(value, -0)).toBe(false);
    expect(Math.round(value * 10) / 10).toBe(value);
  }
  expect(Math.abs(loc.latitude)).toBeLessThanOrEqual(90);
  expect(Math.abs(loc.longitude)).toBeLessThanOrEqual(180);
  expect(loc.latitude === 0 && loc.longitude === 0).toBe(false);
}

describe("every header, one at a time, with hostile values", () => {
  // Values a `Headers` object accepts. Control characters cannot be set in a real header, so
  // they are exercised through percent-escapes (city) and directly through parseCity below.
  const HOSTILE_VALUES: Array<[string, string]> = [
    ["empty", ""],
    ["whitespace (trimmed to empty by Headers)", "   "],
    ["5000 characters", "9".repeat(5000)],
    ["5000 letters", "a".repeat(5000)],
    ["html", "<img src=x onerror=alert(1)>"],
    ["script", "<script>alert(1)</script>"],
    ["encoded script", "%3Cscript%3E"],
    ["sql", "'; DROP TABLE x;--"],
    ["url injection", "1&hourly=x"],
    ["NaN", "NaN"],
    ["Infinity", "Infinity"],
    ["-Infinity", "-Infinity"],
    ["1e400", "1e400"],
    ["hex", "0x1F"],
    ["octal-looking", "0o17"],
    ["binary-looking", "0b11"],
    ["trailing junk", "43.5abc"],
    ["leading junk", "abc43.5"],
    ["two numbers", "43.5 44.5"],
    ["comma list", "43.5, 44.5"],
    ["trailing dot", "43."],
    ["leading dot", ".5"],
    ["sign only", "-"],
    ["double sign", "--5"],
    ["exponent", "5e-1"],
    ["fullwidth digits", "\uFF14\uFF13.5"],
    ["arabic-indic digits", "\u0664\u0663.5"],
    ["unicode minus", "\u22125"],
    ["very large", "999999999999"],
    ["NUL character", "Tok\u0000yo"],
    ["CR LF injection", "Tokyo\r\nSet-Cookie: a=b"],
    ["raw bidi override", "\u202EoykoT"],
    ["raw zero-width", "To\u200Bkyo"],
    ["null text", "null"],
    ["undefined text", "undefined"],
    ["bad percent escape", "%E0%A4%A"],
    ["lone percent", "%"],
    ["overlong UTF-8 slash", "%C0%AF"],
    ["overlong UTF-8 NUL", "%C0%80"],
    ["overlong 3-byte", "%E0%80%AF"],
    ["lone surrogate", "%ED%A0%80"],
    ["NUL escape", "%00"],
    ["bidi override", "%E2%80%AE"],
    ["lowercase country-like", "us"],
    ["three letters", "USA"],
    ["digits for country", "12"],
  ];

  for (const header of HEADER_NAMES) {
    it.each(HOSTILE_VALUES)(`${header} = %s never throws and gives a clean location or null`, (_label, value) => {
      expectCleanOrDefault(parseVisitorLocation(rawHeaders({ [header]: value })));
    });
  }

  it.each([
    ["x-vercel-ip-city", "<script>alert(1)</script>"],
    ["x-vercel-ip-city", "%E0%A4%A"],
    ["x-vercel-ip-city", "%C0%AF"],
    ["x-vercel-ip-city", ""],
    ["x-vercel-ip-city", "a".repeat(5000)],
    ["x-vercel-ip-latitude", "NaN"],
    ["x-vercel-ip-latitude", "1e400"],
    ["x-vercel-ip-latitude", "0x10"],
    ["x-vercel-ip-latitude", "43.5abc"],
    ["x-vercel-ip-latitude", ""],
    ["x-vercel-ip-longitude", "Infinity"],
    ["x-vercel-ip-longitude", "180.0000001"],
    ["x-vercel-ip-longitude", "-180.5"],
    ["x-vercel-ip-longitude", ""],
    ["x-vercel-ip-country", "us1"],
    ["x-vercel-ip-country", "1s"],
    ["x-vercel-ip-country", ""],
  ])("%s = %j alone makes the whole location null (never a mix)", (header, value) => {
    expect(parseVisitorLocation(headers({ [header]: value }))).toBeNull();
  });

  it("treats a duplicated header (joined with a comma by Headers) as invalid, not as its first value", () => {
    const h = headers();
    h.append("x-vercel-ip-latitude", "10");
    expect(parseVisitorLocation(h)).toBeNull();
    const c = headers();
    c.append("x-vercel-ip-city", "Osaka");
    expect(parseVisitorLocation(c)).toBeNull();
    const k = headers();
    k.append("x-vercel-ip-country", "US");
    expect(parseVisitorLocation(k)).toBeNull();
  });

  it("reads header names case-insensitively and ignores unrelated headers", () => {
    const h = new Headers();
    h.set("X-Vercel-IP-City", "Tokyo");
    h.set("X-VERCEL-IP-LATITUDE", "35.6762");
    h.set("x-vercel-ip-longitude", "139.6503");
    h.set("x-vercel-ip-country", "jp");
    h.set("x-forwarded-for", "9.9.9.9");
    expect(parseVisitorLocation(h)).toMatchObject({ city: "Tokyo", country: "JP", latitude: 35.7 });
  });

  it("never lets a pseudo-random header soup throw, and everything it accepts is clean", () => {
    // Deterministic (seeded) so a failure reproduces.
    let seed = 12345;
    const next = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed;
    };
    // Header values are byte strings (at most U+00FF); wider characters only arrive percent-encoded, which "%" and hex cover.
    const alphabet = ["%", "E", "0", "A", "C", "8", "<", ">", ".", "-", "1", "9", "e", " ", "'", "\u00E9", "Z", "a", "\u00AD"];
    const make = () => Array.from({ length: next() % 12 }, () => alphabet[next() % alphabet.length]).join("");
    for (let i = 0; i < 3000; i += 1) {
      const h = new Headers();
      for (const name of HEADER_NAMES) {
        h.set(name, make());
      }
      expectCleanOrDefault(parseVisitorLocation(h));
    }
  });
});

describe("city: control, bidi, overlong and markup input (direct)", () => {
  it.each([
    ["overlong UTF-8 slash", "%C0%AF"],
    ["overlong UTF-8 NUL", "%C0%80"],
    ["overlong 3-byte slash", "%E0%80%AF"],
    ["overlong 4-byte", "%F0%80%80%AF"],
    ["lone high surrogate", "%ED%A0%80"],
    ["lone low surrogate", "%ED%B0%80"],
    ["truncated 2-byte", "%C3"],
    ["truncated 3-byte", "%E2%82"],
    ["invalid continuation", "%80"],
    ["0xFF byte", "%FF"],
    ["escape with non-hex digits", "%ZZ"],
    ["escape cut short", "%4"],
  ])("rejects %s without throwing", (_label, raw) => {
    expect(parseCity(raw)).toBeNull();
  });

  it("never falls back to the raw string when decoding fails", () => {
    expect(parseCity("Tok%E0%A4%Ayo")).toBeNull();
    expect(parseCity("Tokyo%")).toBeNull();
  });

  it.each([
    ["NUL", "To\u0000kyo"],
    ["BEL", "To\u0007kyo"],
    ["ESC", "To\u001Bkyo"],
    ["DEL", "To\u007Fkyo"],
    ["C1 control", "To\u009Fkyo"],
    ["zero-width space", "To\u200Bkyo"],
    ["zero-width joiner", "To\u200Dkyo"],
    ["word joiner", "To\u2060kyo"],
    ["BOM", "To\uFEFFkyo"],
    ["soft hyphen", "To\u00ADkyo"],
    ["LRM and RLM", "To\u200E\u200Fkyo"],
    ["bidi override LRO", "\u202DTokyo\u202C"],
    ["bidi override RLO", "\u202ETokyo\u202C"],
    ["bidi embedding", "\u202AToky\u202Bo"],
    ["bidi isolates", "\u2066To\u2067ky\u2068o\u2069"],
  ])("removes %s so only the clean name remains", (_label, raw) => {
    expect(parseCity(raw)).toBe("Tokyo");
    expect(parseCity(encodeURIComponent(raw))).toBe("Tokyo");
  });

  it.each([
    ["Arabic letter mark (a bidi mark outside the stripped ranges)", "To\u061Cky"],
    ["Mongolian vowel separator", "To\u180Eky"],
    ["emoji", "Tokyo \u{1F600}"],
    ["tag character", "Tokyo\u{E0041}"],
    ["private use", "Tokyo\uE000"],
    ["angle brackets", "Tokyo<b>"],
    ["percent literal after decoding", "100%25"],
    ["backslash", "To\\kyo"],
    ["colon", "To:kyo"],
    ["parenthesis", "Tokyo(1)"],
    ["plus", "To+kyo"],
  ])("never lets %s through (rejected or cleaned, never present in the result)", (_label, raw) => {
    const result = parseCity(encodeURIComponent(raw));
    if (result === null) return;
    expect(result).toMatch(/^[\p{L}\p{M}\p{N} .'\u2019-]+$/u);
  });

  it("rejects HTML wherever it appears and never echoes it", () => {
    for (const raw of ["<img src=x onerror=alert(1)>", "Tokyo<script>", "%3Cb%3EBold%3C%2Fb%3E", "javascript:alert(1)"]) {
      expect(parseCity(raw)).toBeNull();
    }
  });

  it("accepts a name that is exactly 40 code points and truncates 41", () => {
    expect(parseCity("a".repeat(40))).toBe("a".repeat(40));
    expect(parseCity("a".repeat(41))).toBe(`${"a".repeat(39)}\u2026`);
    expect(Array.from(parseCity("\u6771".repeat(41)) ?? "")).toHaveLength(40);
  });

  it("truncates by code point, never splitting a surrogate pair", () => {
    // U+20BB7 is a letter outside the BMP (two UTF-16 units).
    const astral = "\u{20BB7}".repeat(45);
    const result = parseCity(astral) ?? "";
    expect(Array.from(result)).toHaveLength(40);
    expect(result.endsWith("\u2026")).toBe(true);
    expect(result.isWellFormed()).toBe(true);
  });

  it("measures the 200 character cap on the raw (encoded) text", () => {
    // 67 x "%C3%A9" is 402 raw characters but only 67 decoded: rejected by the raw cap.
    expect(parseCity("%C3%A9".repeat(67))).toBeNull();
    expect(parseCity("%C3%A9".repeat(33))).toBe("\u00E9".repeat(33));
  });

  it("normalises to NFC", () => {
    expect(parseCity("Cafe%CC%81")).toBe("Caf\u00E9");
  });

  it("requires at least one letter", () => {
    for (const raw of ["123", "...", "---", "'", "1.2-3", "\u2019"]) expect(parseCity(raw)).toBeNull();
    expect(parseCity("1a")).toBe("1a");
  });

  it("decodes only once (no double decoding)", () => {
    expect(parseCity("%253Cscript%253E")).toBeNull();
    expect(parseCity("Tokyo%2520")).toBeNull();
  });

  it("accepts every escape the helper test uses", () => {
    for (const raw of VALID_ESCAPES) expect(parseCity(`Caf${raw}`)).toBe("Caf\u00E9");
  });
});

describe("coordinates: exact boundaries and odd numbers", () => {
  const lat = (value: string) => parseVisitorLocation(rawHeaders({ "x-vercel-ip-latitude": value }));
  const lon = (value: string) => parseVisitorLocation(rawHeaders({ "x-vercel-ip-longitude": value }));

  it("accepts latitude at exactly +90 and -90, rejects just beyond", () => {
    expect(lat("90")).toMatchObject({ latitude: 90 });
    expect(lat("-90")).toMatchObject({ latitude: -90 });
    expect(lat("90.0")).toMatchObject({ latitude: 90 });
    expect(lat("-90.0000000000")).toMatchObject({ latitude: -90 });
    expect(lat("90.0000000001")).toBeNull();
    expect(lat("-90.0000000001")).toBeNull();
    expect(lat("90.04")).toBeNull(); // rounds to 90 but is out of range as sent
  });

  it("accepts longitude at exactly +180 and -180, rejects just beyond", () => {
    expect(lon("180")).toMatchObject({ longitude: 180 });
    expect(lon("-180")).toMatchObject({ longitude: -180 });
    expect(lon("180.0000000001")).toBeNull();
    expect(lon("-180.0000000001")).toBeNull();
    expect(lon("181")).toBeNull();
  });

  it("accepts a longitude that is valid for longitude but not for latitude", () => {
    expect(lon("120")).toMatchObject({ longitude: 120 });
    expect(lat("120")).toBeNull();
  });

  it("accepts -0 on one axis as 0 (never -0), rejects it on both axes", () => {
    for (const raw of ["-0", "-0.0", "0", "0.00"]) {
      const loc = lat(raw);
      expect(loc?.latitude).toBe(0);
      expect(Object.is(loc?.latitude, 0)).toBe(true);
    }
    const both = parseVisitorLocation(headers({ "x-vercel-ip-latitude": "-0", "x-vercel-ip-longitude": "-0.0" }));
    expect(both).toBeNull();
    const tiny = parseVisitorLocation(headers({ "x-vercel-ip-latitude": "-0.04", "x-vercel-ip-longitude": "0.04" }));
    // Both ROUND to zero but were not sent as (0, 0): accepted, and normalised.
    expect(tiny).toMatchObject({ latitude: 0, longitude: 0 });
    expect(Object.is(tiny?.latitude, 0)).toBe(true);
  });

  it.each(["1e400", "-1e400", "1E3", "1e-3", "Infinity", "-Infinity", "NaN", "0x5A", "0b1", "43.5.5", "43..5", "4 3", "43,5", "43.5\u00A0x", "\uFF14\uFF13"])(
    "rejects %j for latitude and for longitude",
    (raw) => {
      expect(lat(raw)).toBeNull();
      expect(lon(raw)).toBeNull();
    },
  );

  it("rounds half values consistently (half toward +infinity, which is fine for blurring)", () => {
    expect(roundCoordinate(0.05)).toBe(0.1);
    expect(roundCoordinate(35.25)).toBe(35.3);
    expect(roundCoordinate(-35.25)).toBe(-35.2);
    expect(roundCoordinate(-0.05)).toBe(0);
    expect(Object.is(roundCoordinate(-0.05), 0)).toBe(true);
    expect(roundCoordinate(89.96)).toBe(90);
    expect(roundCoordinate(-179.96)).toBe(-180);
  });

  it("rounding is idempotent and keeps at most one decimal", () => {
    for (const raw of ["43.4643", "-80.5204", "12.3456789012", "0.04", "-0.04", "179.95", "-89.99"]) {
      const once = roundCoordinate(Number(raw));
      expect(roundCoordinate(once)).toBe(once);
      expect(String(once)).toMatch(/^-?\d{1,3}(\.\d)?$/);
    }
  });

  it("never returns the unrounded value", () => {
    const loc = parseVisitorLocation(headers({ "x-vercel-ip-latitude": "35.6762", "x-vercel-ip-longitude": "-139.6503" }));
    expect(JSON.stringify(loc)).not.toMatch(/35\.6762|139\.6503|35\.67|139\.65/);
  });
});

describe("country: case and shape", () => {
  it.each(["us", "Us", "uS", "US"])("accepts %s as US", (raw) => {
    expect(parseCountry(raw)).toBe("US");
  });

  it.each(["USA", "U", "", " ", "1S", "U1", "--", "\u0130S", "\u00DF\u00DF", "\uFF35\uFF33", "U\u200BS", "u s", "us ", "<s", "\u{1F1FA}\u{1F1F8}"])(
    "rejects %j",
    (raw) => {
      expect(parseCountry(raw)).toBeNull();
    },
  );
});
