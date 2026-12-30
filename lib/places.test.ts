import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MapsDataError, PLACES, PLACE_CATEGORIES, validatePlaces } from "@/lib/places";
import type { Place } from "@/types/places";

function place(overrides: Partial<Place> = {}): Place {
  return {
    id: "test-place",
    name: "Test",
    category: "coop",
    city: "Toronto, ON",
    lat: 43.65,
    lng: -79.38,
    role: "Engineer",
    period: "2024",
    precision: "city",
    ...overrides,
  };
}

describe("validatePlaces logo", () => {
  it("accepts no logo and a path under /phone/", () => {
    expect(() => validatePlaces([place({ id: "a" }), place({ id: "b", logo: "/phone/linkedin/amazon.png" })])).not.toThrow();
  });

  it.each([
    ["an external URL", "https://example.com/logo.png"],
    ["a protocol-relative URL", "//example.com/phone/logo.png"],
    ["a path outside /phone/", "/images/logo.png"],
    ["a relative path", "phone/logo.png"],
    ["a path that climbs out of /phone/", "/phone/../secret.png"],
    ["an empty string", ""],
  ])("rejects %s", (_label, logo) => {
    const run = () => validatePlaces([place({ logo })]);
    expect(run).toThrow(MapsDataError);
    expect(run).toThrow(/logo/);
  });

  it("gives the five logo places a logo that exists on disk, and the living place none", () => {
    const withLogo = PLACES.filter((p) => p.logo !== undefined).map((p) => p.id);
    expect(withLogo.sort()).toEqual(["amazon", "atelier", "bluedot", "essos", "uwaterloo"]);
    for (const p of PLACES) {
      if (p.logo) expect(existsSync(join(process.cwd(), "public", p.logo)), p.logo).toBe(true);
    }
    expect(PLACES.find((p) => p.category === "living")?.logo).toBeUndefined();
  });

  it("uses the short period text, and none for Home", () => {
    expect(PLACES.map((p) => p.period)).toEqual(["Jan – Apr 2027", "May – Aug 2026", "Dec 2025 – Apr 2026", "May – Nov 2025", "2024 – Apr 2028", undefined]);
  });

  it("gives every place the one role line shown under its name", () => {
    expect(PLACES.map((p) => [p.name, p.role])).toEqual([
      ["Essos", "Software Engineering Intern"],
      ["Amazon", "Software Development Engineer"],
      ["Atelier", "Co-founder"],
      ["BlueDot", "Software and Data Engineer"],
      ["University of Waterloo", "Bachelors of Computer Science"],
      ["Home", "Vaughan, ON"],
    ]);
    expect(PLACES.find((p) => p.id === "atelier")?.detail).toBe("Telora fellowship, backed by YC alum");
    expect(PLACES.filter((p) => p.detail).map((p) => p.id)).toEqual(["atelier"]);
  });
});

describe("validatePlaces", () => {
  it("returns the list it was given when valid", () => {
    const list = [place({ id: "a" }), place({ id: "b" })];
    expect(validatePlaces(list)).toBe(list);
  });

  it("accepts an empty list and the coordinate limits", () => {
    expect(validatePlaces([])).toEqual([]);
    expect(() => validatePlaces([place({ id: "a", lat: 90, lng: 180 }), place({ id: "b", lat: -90, lng: -180 })])).not.toThrow();
  });

  it("rejects duplicate ids with a MapsDataError naming the id", () => {
    const run = () => validatePlaces([place({ id: "dup" }), place({ id: "dup", name: "Other" })]);
    expect(run).toThrow(MapsDataError);
    expect(run).toThrow(/dup/);
  });

  it.each([
    ["lat above 90", { lat: 90.0001 }],
    ["lat below -90", { lat: -91 }],
    ["lng above 180", { lng: 180.5 }],
    ["lng below -180", { lng: -181 }],
    ["NaN lat", { lat: Number.NaN }],
    ["Infinity lng", { lng: Number.POSITIVE_INFINITY }],
  ])("rejects out-of-range or non-finite coordinates: %s", (_label, overrides) => {
    expect(() => validatePlaces([place(overrides)])).toThrow(MapsDataError);
  });

  it("rejects an unknown category", () => {
    const bad = place({ category: "work" as unknown as Place["category"] });
    expect(() => validatePlaces([bad])).toThrow(MapsDataError);
  });

  it.each(["name", "city", "role", "period"] as const)("rejects a blank %s", (field) => {
    expect(() => validatePlaces([place({ [field]: "   " })])).toThrow(MapsDataError);
  });

  it("rejects a missing role, and accepts a place with no period", () => {
    expect(() => validatePlaces([place({ role: undefined as unknown as string })])).toThrow(MapsDataError);
    expect(() => validatePlaces([place({ role: "  " })])).toThrow(/role/);
    expect(() => validatePlaces([place({ period: undefined })])).not.toThrow();
  });

  it.each(["Not Kebab", "UPPER", "under_score", "-lead", "trail-", ""])("rejects the non-kebab-case id %j", (id) => {
    expect(() => validatePlaces([place({ id })])).toThrow(MapsDataError);
  });

  describe("privacy rule: living places are city-level only", () => {
    it("accepts a living place with city precision", () => {
      expect(() => validatePlaces([place({ category: "living", precision: "city" })])).not.toThrow();
    });

    it.each(["campus", "office"] as const)("rejects a living place with %s precision", (precision) => {
      const run = () => validatePlaces([place({ category: "living", precision })]);
      expect(run).toThrow(MapsDataError);
      expect(run).toThrow(/living/);
    });

    it("still allows office and campus precision for co-op and school", () => {
      expect(() =>
        validatePlaces([place({ id: "a", category: "coop", precision: "office" }), place({ id: "b", category: "school", precision: "campus" })]),
      ).not.toThrow();
    });
  });
});

describe("MapsDataError", () => {
  it("is an Error with its own name", () => {
    const error = new MapsDataError("x");
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("MapsDataError");
    expect(error.message).toBe("x");
  });
});

describe("PLACES seed data", () => {
  it("passes validation again (the module validated it on import)", () => {
    expect(() => validatePlaces(PLACES)).not.toThrow();
  });

  it("has unique ids", () => {
    expect(new Set(PLACES.map((p) => p.id)).size).toBe(PLACES.length);
  });

  it("has at least one place in every category", () => {
    for (const category of PLACE_CATEGORIES) {
      expect(PLACES.some((p) => p.category === category)).toBe(true);
    }
  });

  it("keeps every living place at city precision", () => {
    for (const p of PLACES.filter((x) => x.category === "living")) expect(p.precision).toBe("city");
  });

  it("is ordered by category: co-op, then school, then living", () => {
    const order = PLACES.map((p) => PLACE_CATEGORIES.indexOf(p.category));
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  // The owner has not confirmed any seed. Flipping this test is the signal that data went live.
  it("is entirely draft until the owner confirms it", () => {
    expect(PLACES.every((p) => p.draft === true)).toBe(true);
  });

  it("has no street addresses in any display field", () => {
    for (const p of PLACES) expect(`${p.name} ${p.city} ${p.detail ?? ""}`).not.toMatch(/\d+\s+\w+\s+(street|st\.|avenue|ave|road|rd|drive|dr)\b/i);
  });
});

describe("living places are coarse", () => {
  const living = (overrides: Partial<Place>) => place({ id: "living-x", category: "living", ...overrides });

  it("rejects a living place with more than 2 decimals in lat or lng, naming the id", () => {
    for (const bad of [{ lat: 43.6532 }, { lng: -79.3832 }, { lat: 43.651 }, { lng: -79.381 }]) {
      const run = () => validatePlaces([living(bad)]);
      expect(run).toThrow(MapsDataError);
      expect(run).toThrow(/living-x/);
    }
  });

  it("accepts a living place with 2 or fewer decimals", () => {
    expect(() => validatePlaces([living({ lat: 43.65, lng: -79.38 }), living({ id: "living-y", lat: 43, lng: -80.5 })])).not.toThrow();
  });

  it("does not apply the limit to co-op and school places", () => {
    expect(() => validatePlaces([place({ lat: 43.472312, lng: -80.544933 })])).not.toThrow();
  });

  it("holds for every seed living place", () => {
    for (const p of PLACES.filter((candidate) => candidate.category === "living")) {
      expect(Math.round(p.lat * 100) / 100, p.id).toBe(p.lat);
      expect(Math.round(p.lng * 100) / 100, p.id).toBe(p.lng);
    }
  });
});
