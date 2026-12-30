import { describe, expect, it } from "vitest";
import { formatSignedDate } from "./guestbookDates";

const now = new Date(2026, 10, 20, 15, 0, 0);
const at = (day: number, hour = 9) => new Date(2026, 10, day, hour).toISOString();

describe("formatSignedDate", () => {
  it("says Today and Yesterday", () => {
    expect(formatSignedDate(at(20, 1), now)).toBe("Today");
    expect(formatSignedDate(at(19, 23), now)).toBe("Yesterday");
  });

  it("counts 2 to 6 days", () => {
    expect(formatSignedDate(at(18), now)).toBe("2 days ago");
    expect(formatSignedDate(at(14), now)).toBe("6 days ago");
  });

  it("uses a fixed-format date from 7 days", () => {
    expect(formatSignedDate(at(13), now)).toBe("13 Nov 2026");
    expect(formatSignedDate(new Date(2025, 0, 3).toISOString(), now)).toBe("3 Jan 2025");
  });

  it("treats a date in the future as Today", () => {
    expect(formatSignedDate(at(25), now)).toBe("Today");
  });

  it("returns an empty string for an invalid date", () => {
    expect(formatSignedDate("nope", now)).toBe("");
  });
});
