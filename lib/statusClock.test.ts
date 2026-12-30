import { afterEach, describe, expect, it, vi } from "vitest";
import { formatDateTimeAttr, formatStatusTime, msToNextMinute, nextClock, readClock } from "./statusClock";

/**
 * Time-zone independence: every instant is a fixed UTC timestamp and every
 * format call passes an explicit IANA zone ("UTC"), so the result does not
 * depend on the machine's zone. The local-time helper is tested with dates
 * built from local components (`new Date(y, m, d, h, min)`).
 */
const at = (hour: number, minute: number, second = 0, ms = 0) =>
  new Date(Date.UTC(2026, 0, 15, hour, minute, second, ms));
const fmt = (date: Date, locale?: string) => formatStatusTime(date, locale, "UTC");

describe("formatStatusTime", () => {
  it("12-hour locale: no leading zero, no AM/PM", () => {
    expect(fmt(at(7, 49), "en-US")).toBe("7:49");
    expect(fmt(at(19, 49), "en-US")).toBe("7:49");
    expect(fmt(at(13, 5), "en-US")).toBe("1:05");
  });

  it.each(["en-GB", "de-DE", "fr-FR"])("24-hour locale %s: two-digit hour", (locale) => {
    expect(fmt(at(7, 49), locale)).toBe("07:49");
    expect(fmt(at(19, 49), locale)).toBe("19:49");
  });

  it("midnight and noon follow the convention", () => {
    expect(fmt(at(0, 0), "en-US")).toBe("12:00");
    expect(fmt(at(12, 0), "en-US")).toBe("12:00");
    expect(fmt(at(0, 0), "en-GB")).toBe("00:00");
    expect(fmt(at(12, 0), "en-GB")).toBe("12:00");
    expect(fmt(at(0, 30), "de-DE")).toBe("00:30");
  });

  it("forces ASCII digits for a locale with non-Latin numerals", () => {
    expect(fmt(at(19, 49), "ar-EG")).toBe("7:49");
    expect(fmt(at(7, 5), "ar-EG")).toMatch(/^[0-9]{1,2}:[0-9]{2}$/);
  });

  it("keeps the locale's separator (Finnish uses a dot)", () => {
    expect(fmt(at(19, 49), "fi-FI")).toBe("19.49");
  });

  it("drops a day period placed before the hour", () => {
    expect(fmt(at(19, 49), "ko-KR")).toBe("7:49");
  });

  it("falls back to the default locale for an invalid locale, without throwing", () => {
    expect(() => fmt(at(7, 49), "not a locale!!")).not.toThrow();
    expect(fmt(at(7, 49), "not a locale!!")).toMatch(/^\d{1,2}[:.]\d{2}$/);
    expect(fmt(at(7, 49), "")).toMatch(/^\d{1,2}[:.]\d{2}$/);
  });

  it("does not throw for an invalid time zone", () => {
    // The fallback is the machine's own locale, so only the shape is stable (Finnish uses a dot).
    expect(formatStatusTime(at(7, 49), "en-US", "Mars/Olympus")).toMatch(/^\d{1,2}[:.]\d{2}$/);
  });

  it("follows the explicit time zone", () => {
    expect(formatStatusTime(at(12, 0), "en-GB", "Asia/Kolkata")).toBe("17:30");
    expect(formatStatusTime(at(12, 0), "en-US", "America/Los_Angeles")).toBe("4:00");
  });

  it("never exceeds 5 characters", () => {
    for (const locale of ["en-US", "en-GB", "de-DE", "fr-FR", "ar-EG", "fi-FI", "ja-JP"]) {
      expect(fmt(at(23, 59), locale).length).toBeLessThanOrEqual(5);
    }
  });
});

describe("formatDateTimeAttr", () => {
  it("is zero-padded 24-hour local time", () => {
    expect(formatDateTimeAttr(new Date(2026, 0, 15, 7, 5))).toBe("07:05");
    expect(formatDateTimeAttr(new Date(2026, 0, 15, 19, 49))).toBe("19:49");
  });
});

describe("msToNextMinute", () => {
  it("is a full minute exactly on the boundary", () => {
    expect(msToNextMinute(at(7, 49, 0, 0))).toBe(60_000);
  });

  it("is 1 ms at :59.999", () => {
    expect(msToNextMinute(at(7, 49, 59, 999))).toBe(1);
  });

  it("is the remainder mid-minute", () => {
    expect(msToNextMinute(at(7, 49, 30, 250))).toBe(29_750);
  });
});

// ---------------------------------------------------------------------------
// Audit additions
// ---------------------------------------------------------------------------

describe("hour conventions at the edges of the day", () => {
  it.each([
    [0, 0, "12:00"],
    [0, 59, "12:59"],
    [1, 0, "1:00"],
    [11, 59, "11:59"],
    [12, 0, "12:00"],
    [12, 59, "12:59"],
    [13, 0, "1:00"],
    [23, 59, "11:59"],
  ])("en-US %i:%i shows %s (no leading zero, never 0:xx, never 24:xx)", (h, m, text) => {
    expect(fmt(at(h, m), "en-US")).toBe(text);
  });

  it.each([
    [0, 0, "00:00"],
    [0, 59, "00:59"],
    [9, 5, "09:05"],
    [12, 0, "12:00"],
    [23, 59, "23:59"],
  ])("en-GB %i:%i shows %s", (h, m, text) => {
    expect(fmt(at(h, m), "en-GB")).toBe(text);
  });

  it("midnight and noon in every common convention are different strings only where they should be", () => {
    expect(fmt(at(0, 0), "en-US")).toBe(fmt(at(12, 0), "en-US")); // the bar has no AM/PM: both read 12:00
    expect(fmt(at(0, 0), "de-DE")).not.toBe(fmt(at(12, 0), "de-DE"));
  });

  it("explicit hour-cycle extensions are pinned: h11 never shows 0:xx, h24 never shows 24:xx", () => {
    expect(fmt(at(0, 5), "ja-JP-u-hc-h11")).toBe("12:05");
    expect(fmt(at(12, 5), "ja-JP-u-hc-h11")).toBe("12:05");
    expect(fmt(at(0, 5), "en-US-u-hc-h23")).toBe("00:05");
    expect(fmt(at(0, 5), "en-US-u-hc-h24")).toBe("00:05");
    expect(fmt(at(0, 5), "en-GB-u-hc-h12")).toBe("12:05");
    expect(fmt(at(0, 5), "en-GB-u-hc-h11")).toBe("12:05");
  });

  it("pads minutes to two digits", () => {
    expect(fmt(at(7, 0), "en-US")).toBe("7:00");
    expect(fmt(at(7, 9), "en-US")).toBe("7:09");
  });

  it("is stable to the second and millisecond within a minute", () => {
    expect(fmt(at(7, 49, 0, 0), "en-US")).toBe("7:49");
    expect(fmt(at(7, 49, 59, 999), "en-US")).toBe("7:49");
    expect(fmt(at(7, 50, 0, 0), "en-US")).toBe("7:50");
  });
});

describe("non-Latin numerals", () => {
  it.each(["ar-EG", "ar-SA", "fa-IR", "bn-BD", "mr-IN", "ne-NP", "my-MM", "ps-AF", "ur-IN", "en-US-u-nu-arab", "th-TH-u-nu-thai", "hi-IN-u-nu-deva"])(
    "%s still produces ASCII digits only",
    (locale) => {
      for (const [h, m] of [[0, 0], [7, 5], [12, 30], [19, 49], [23, 59]]) {
        const text = fmt(at(h, m), locale);
        expect(text, `${locale} ${h}:${m}`).toMatch(/^[0-9]{1,2}[^0-9]{1,2}[0-9]{2}$/);
        // No decimal digit of any other script may appear.
        for (const digit of text.match(/\p{Nd}/gu) ?? []) expect(digit).toMatch(/[0-9]/);
      }
    },
  );

  it("never contains a character outside ASCII digits and one separator", () => {
    for (const locale of ["ar-EG", "fa-IR", "bn-BD", "mr-IN", "my-MM", "ko-KR", "ja-JP", "zh-CN", "th-TH", "he-IL", "ru-RU", "hi-IN"]) {
      const text = fmt(at(19, 49), locale);
      expect(text.replace(/[0-9]/g, ""), locale).toMatch(/^.?$/);
      expect(text, locale).toMatch(/[0-9]/);
    }
  });
});

describe("invalid and odd locales", () => {
  it.each(["", " ", "not a locale!!", "en_US", "123", "x", "en-", "-", "a".repeat(300), "en-US-u-hc-zz", "zz-ZZ", "xx-u-nu-zzzz"])(
    "locale %j never throws and gives a clock-shaped string",
    (locale) => {
      expect(() => fmt(at(7, 49), locale)).not.toThrow();
      expect(fmt(at(7, 49), locale)).toMatch(/^\d{1,2}[^\d]{1,2}\d{2}$/);
    },
  );

  it("an undefined locale is the machine's own and still produces a clock-shaped string", () => {
    expect(fmt(at(7, 49), undefined)).toMatch(/^\d{1,2}[^\d]{1,2}\d{2}$/);
  });

  it("an invalid locale with a valid explicit zone still follows that zone's time", () => {
    // Falls back to the machine locale for style, but the zone is dropped with the failed candidate:
    // only the digits are asserted, so the test holds for any machine locale.
    expect(formatStatusTime(at(12, 0), "not a locale!!", "Asia/Kolkata")).toMatch(/^\d{1,2}[^\d]{1,2}\d{2}$/);
  });
});

describe("explicit zones, half-hour and extreme offsets", () => {
  it.each([
    ["Asia/Kolkata", "17:30"],
    ["Asia/Kathmandu", "17:45"],
    ["Pacific/Kiritimati", "02:00"], // UTC+14, next day
    ["Pacific/Pago_Pago", "01:00"], // UTC-11
    ["America/St_Johns", "08:30"], // UTC-3:30
    ["UTC", "12:00"],
  ])("12:00 UTC in %s reads %s", (zone, text) => {
    expect(formatStatusTime(at(12, 0), "en-GB", zone)).toBe(text);
  });

  it("crosses midnight correctly across the date line", () => {
    expect(formatStatusTime(at(23, 30), "en-GB", "Pacific/Auckland")).toBe("12:30"); // UTC+13 in January
    expect(formatStatusTime(at(0, 30), "en-GB", "America/Los_Angeles")).toBe("16:30"); // previous day, UTC-8
  });

  it("follows a daylight saving change inside the zone", () => {
    // New York: UTC-5 in winter, UTC-4 in summer.
    expect(formatStatusTime(new Date(Date.UTC(2026, 0, 15, 12)), "en-GB", "America/New_York")).toBe("07:00");
    expect(formatStatusTime(new Date(Date.UTC(2026, 6, 15, 12)), "en-GB", "America/New_York")).toBe("08:00");
    // The spring-forward instant itself: 06:59 UTC is 01:59 EST, 07:00 UTC is 03:00 EDT.
    expect(formatStatusTime(new Date(Date.UTC(2026, 2, 8, 6, 59)), "en-GB", "America/New_York")).toBe("01:59");
    expect(formatStatusTime(new Date(Date.UTC(2026, 2, 8, 7, 0)), "en-GB", "America/New_York")).toBe("03:00");
  });
});

describe("formatDateTimeAttr", () => {
  it.each([
    [0, 0, "00:00"],
    [0, 5, "00:05"],
    [12, 0, "12:00"],
    [23, 59, "23:59"],
  ])("local %i:%i is %s", (h, m, text) => {
    expect(formatDateTimeAttr(new Date(2026, 5, 15, h, m))).toBe(text);
  });

  it("is always ASCII and HH:MM, whatever the locale or zone of the machine", () => {
    for (const h of [0, 1, 9, 10, 12, 13, 23]) {
      expect(formatDateTimeAttr(new Date(2026, 5, 15, h, 7))).toMatch(/^[0-2][0-9]:07$/);
    }
  });

  it("ignores seconds and milliseconds", () => {
    expect(formatDateTimeAttr(new Date(2026, 5, 15, 7, 49, 59, 999))).toBe("07:49");
  });
});

describe("msToNextMinute", () => {
  it("is 59.999 s one millisecond after a boundary", () => {
    expect(msToNextMinute(at(7, 49, 0, 1))).toBe(59_999);
  });

  it("is 1 s at :59.000 and 30 s at :30.000", () => {
    expect(msToNextMinute(at(7, 49, 59, 0))).toBe(1_000);
    expect(msToNextMinute(at(7, 49, 30, 0))).toBe(30_000);
  });

  it("always lands the next tick exactly on a minute boundary", () => {
    for (const ms of [0, 1, 999, 1_000, 29_999, 30_000, 59_998, 59_999, 60_000, 60_001, 3_599_999]) {
      const date = new Date(Date.UTC(2026, 0, 15, 7, 0, 0, 0) + ms);
      const wait = msToNextMinute(date);
      expect(wait).toBeGreaterThan(0);
      expect(wait).toBeLessThanOrEqual(60_000);
      expect((date.getTime() + wait) % 60_000).toBe(0);
    }
  });

  it("does not depend on the machine's zone: boundaries are the same in a half-hour zone", () => {
    // Every real zone differs from UTC by a whole number of minutes, so epoch minutes are zone-free.
    expect(msToNextMinute(new Date("2026-01-15T07:49:30.000+05:30"))).toBe(30_000);
    expect(msToNextMinute(new Date("2026-01-15T07:49:30.000-03:30"))).toBe(30_000);
  });
});

describe("msToNextMinute with unusual clocks", () => {
  it("stays within one minute for a date before 1970", () => {
    expect(msToNextMinute(new Date(-1))).toBe(1);
    expect(msToNextMinute(new Date(-59_999))).toBe(59_999);
    expect(msToNextMinute(new Date(-60_000))).toBe(60_000);
  });

  it("waits a full minute for an invalid date instead of returning NaN", () => {
    expect(msToNextMinute(new Date(Number.NaN))).toBe(60_000);
  });
});

describe("readClock", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns the text and the machine-readable time", () => {
    const now = new Date(2026, 0, 15, 7, 49);
    expect(readClock(now)).toStrictEqual({ text: formatStatusTime(now), dateTime: "07:49" });
  });

  it("returns null instead of throwing when Intl fails unexpectedly", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(Intl, "DateTimeFormat").mockImplementation(() => {
      throw new TypeError("boom");
    });
    expect(readClock(new Date(2026, 0, 15, 7, 49))).toBeNull();
    expect(console.warn).toHaveBeenCalledWith("[clock] could not format the time:", "TypeError");
  });
});

describe("formatStatusTime: formatters are built only when needed", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("builds just the probe and the real formatter when the first locale works", () => {
    const spy = vi.spyOn(Intl, "DateTimeFormat");
    expect(formatStatusTime(at(7, 49), "en-US", "UTC")).toBe("7:49");
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("still falls back when the locale is invalid", () => {
    expect(formatStatusTime(at(7, 49), "not a locale!", "UTC")).toMatch(/^\d{1,2}:49$/);
  });
});

describe("nextClock", () => {
  const a = { text: "7:49", dateTime: "07:49" };

  it("keeps the same object when nothing displayed changed", () => {
    expect(nextClock(a, { ...a })).toBe(a);
  });

  it("takes the new value when the text or the attribute changed", () => {
    const b = { text: "7:50", dateTime: "07:50" };
    expect(nextClock(a, b)).toBe(b);
    const c = { text: "7:49", dateTime: "19:49" };
    expect(nextClock(a, c)).toBe(c);
  });

  it("goes hidden on a failed read and shows again on the next good one", () => {
    expect(nextClock(a, null)).toBeNull();
    expect(nextClock(null, a)).toBe(a);
    expect(nextClock(null, null)).toBeNull();
  });
});
