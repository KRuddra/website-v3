import { describe, expect, it } from "vitest";
import { BjjDataError } from "./bjjAcademies";
import { BJJ_PROFILE, beltLabel, beltStripes, validateProfile } from "./bjjProfile";

describe("BJJ_PROFILE", () => {
  it("is Ruddra, 20, white belt with one stripe", () => {
    expect(BJJ_PROFILE).toEqual({ name: "Ruddra", age: 20, belt: { color: "white", stripes: 1 } });
  });
});

describe("validateProfile", () => {
  const base = { name: "A", age: 20, belt: { color: "white", stripes: 1 } } as const;

  it("returns a valid profile unchanged", () => {
    expect(validateProfile(base)).toBe(base);
  });

  it.each([-1, 5, 1.5, Number.NaN])("rejects %s stripes", (stripes) => {
    expect(() => validateProfile({ ...base, belt: { color: "white", stripes } })).toThrow(BjjDataError);
  });

  it("rejects an empty name and a bad age", () => {
    expect(() => validateProfile({ ...base, name: " " })).toThrow(BjjDataError);
    expect(() => validateProfile({ ...base, age: -1 })).toThrow(BjjDataError);
    expect(() => validateProfile({ ...base, age: 20.5 })).toThrow(BjjDataError);
  });
});

describe("beltStripes", () => {
  it("returns none for zero", () => {
    expect(beltStripes(0)).toEqual([]);
  });

  it("puts a single stripe at 12.6% and 9.2% wide", () => {
    expect(beltStripes(1)).toEqual([{ left: 12.6, width: 9.2 }]);
  });

  it("spaces stripes evenly without overlap and inside the bar", () => {
    const stripes = beltStripes(4);
    expect(stripes).toHaveLength(4);
    const pitch = stripes[1]!.left - stripes[0]!.left;
    expect(pitch).toBeGreaterThan(9.2);
    stripes.forEach((s, i) => expect(s.left).toBeCloseTo(12.6 + i * pitch));
    const last = stripes[3]!;
    expect(last.left + last.width).toBeLessThan(100);
  });

  it("rejects counts outside 0 to 4", () => {
    expect(() => beltStripes(5)).toThrow(BjjDataError);
    expect(() => beltStripes(-1)).toThrow(BjjDataError);
  });
});

describe("beltLabel", () => {
  it("reads singular, plural and zero", () => {
    expect(beltLabel({ color: "white", stripes: 1 })).toBe("White belt, 1 stripe");
    expect(beltLabel({ color: "white", stripes: 3 })).toBe("White belt, 3 stripes");
    expect(beltLabel({ color: "white", stripes: 0 })).toBe("White belt");
  });
});
