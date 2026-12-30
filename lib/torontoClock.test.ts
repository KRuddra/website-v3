import { describe, expect, it } from "vitest";
import { CLOCK_PLACEHOLDER, formatTorontoTime, TorontoClockError } from "@/lib/torontoClock";

describe("formatTorontoTime", () => {
  it("formats winter time (EST, UTC-5) as HH:MM:SS", () => {
    expect(formatTorontoTime(new Date("2026-01-15T17:07:35Z"))).toBe("12:07:35");
  });

  it("formats summer time (EDT, UTC-4) as HH:MM:SS", () => {
    expect(formatTorontoTime(new Date("2026-07-15T17:07:35Z"))).toBe("13:07:35");
  });

  it("jumps from 01:59:59 to 03:00:00 across the March spring-forward", () => {
    expect(formatTorontoTime(new Date("2026-03-08T06:59:59Z"))).toBe("01:59:59");
    expect(formatTorontoTime(new Date("2026-03-08T07:00:00Z"))).toBe("03:00:00");
  });

  it("repeats the 01:00 hour across the November fall-back", () => {
    expect(formatTorontoTime(new Date("2026-11-01T05:30:00Z"))).toBe("01:30:00");
    expect(formatTorontoTime(new Date("2026-11-01T06:30:00Z"))).toBe("01:30:00");
  });

  it("prints midnight as 00, never 24, and pads single digits", () => {
    expect(formatTorontoTime(new Date("2026-01-15T05:00:00Z"))).toBe("00:00:00");
    expect(formatTorontoTime(new Date("2026-01-15T05:05:09Z"))).toBe("00:05:09");
  });

  it("always matches the placeholder's shape", () => {
    expect(formatTorontoTime(new Date("2026-06-30T23:59:59Z"))).toMatch(/^\d{2}:\d{2}:\d{2}$/);
    expect(CLOCK_PLACEHOLDER).toMatch(/^\d{2}:\d{2}:\d{2}$/);
  });

  it("throws a TorontoClockError for an invalid date", () => {
    expect(() => formatTorontoTime(new Date(Number.NaN))).toThrow(TorontoClockError);
  });
});
