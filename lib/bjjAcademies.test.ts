import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { BjjAcademy } from "@/types/bjj";
import { BJJ_ACADEMIES, BjjDataError, validateAcademies } from "./bjjAcademies";

const valid = (overrides: Partial<BjjAcademy> = {}): BjjAcademy => ({
  id: "a",
  name: "A",
  city: "City",
  url: "https://example.com/",
  icon: "/phone/mybjj/toronto.png",
  ...overrides,
});

describe("BJJ_ACADEMIES", () => {
  it("lists the academies in display order with their cities", () => {
    expect(BJJ_ACADEMIES.map((a) => [a.name, a.city])).toEqual([
      ["Chesswood BJJ", "Toronto"],
      ["Lions MMA", "Vancouver"],
      ["The Lab Jiu Jitsu", "Waterloo"],
      ["Masterskya HQ", "New York City"],
    ]);
  });

  it("links to the exact academy sites", () => {
    expect(BJJ_ACADEMIES.map((a) => a.url)).toEqual([
      "https://chesswoodbjj.com/",
      "https://www.lionsmma.ca/",
      "https://labjiujitsu.com/",
      "https://masterskya.com/masterskya-hq-nyc/",
    ]);
  });

  it("marks only Masterskya as upcoming", () => {
    expect(BJJ_ACADEMIES.filter((a) => a.upcoming).map((a) => a.name)).toEqual(["Masterskya HQ"]);
  });

  it("has unique ids", () => {
    expect(new Set(BJJ_ACADEMIES.map((a) => a.id)).size).toBe(BJJ_ACADEMIES.length);
  });

  it.each(BJJ_ACADEMIES.map((a) => [a.name, a.icon] as const))("has an icon file on disk for %s", (_name, icon) => {
    expect(icon.startsWith("/phone/mybjj/")).toBe(true);
    expect(existsSync(join(process.cwd(), "public", icon))).toBe(true);
  });
});

describe("validateAcademies", () => {
  const one = valid({ id: "b", upcoming: true });

  it("returns valid data unchanged", () => {
    const list = [valid(), one];
    expect(validateAcademies(list)).toBe(list);
  });

  it("rejects an http URL", () => {
    expect(() => validateAcademies([valid({ url: "http://example.com/" }), one])).toThrow(BjjDataError);
  });

  it("rejects an unparseable URL", () => {
    expect(() => validateAcademies([valid({ url: "not a url" }), one])).toThrow(BjjDataError);
  });

  it("rejects a non-web scheme such as javascript:", () => {
    expect(() => validateAcademies([valid({ url: "javascript:alert(1)" }), one])).toThrow(BjjDataError);
  });

  it("rejects an icon outside /phone/mybjj/", () => {
    expect(() => validateAcademies([valid({ icon: "/phone/other.png" }), one])).toThrow(BjjDataError);
    expect(() => validateAcademies([valid({ icon: "phone/mybjj/x.png" }), one])).toThrow(BjjDataError);
  });

  it("accepts no upcoming academy (after he starts at it)", () => {
    expect(() => validateAcademies([valid()])).not.toThrow();
  });

  it("rejects duplicate ids", () => {
    expect(() => validateAcademies([valid(), valid()])).toThrow(/Duplicate academy id/);
  });

  it("rejects two upcoming academies", () => {
    expect(() => validateAcademies([valid({ upcoming: true }), one])).toThrow(/found 2/);
  });

  it("throws an error named BjjDataError", () => {
    try {
      validateAcademies([valid({ url: "http://example.com/" })]);
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(Error);
      expect((error as Error).name).toBe("BjjDataError");
    }
  });
});
