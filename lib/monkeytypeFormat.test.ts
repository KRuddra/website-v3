import { describe, expect, it } from "vitest";
import {
  HEATMAP_STEP_STARTS,
  formatClockDuration,
  formatJoinDate,
  formatLastTestTime,
  formatLeaderboardPercent,
  formatOrdinalRank,
  formatRelativeTime,
  formatStreakDays,
  formatWholePercent,
  formatXpCaption,
  heatmapStep,
  levelXp,
  splitIntoWeeks,
} from "@/lib/monkeytypeFormat";

const DAY = 86_400_000;

describe("formatClockDuration", () => {
  it.each([
    [0, "00:00:00"],
    [1, "00:00:01"],
    [59, "00:00:59"],
    [60, "00:01:00"],
    [3599, "00:59:59"],
    [3600, "01:00:00"],
    [17792.28, "04:56:32"],
    [99 * 3600 + 59 * 60 + 59, "99:59:59"],
    [100 * 3600, "100:00:00"],
    [1234 * 3600 + 5, "1234:00:05"],
  ])("%s seconds -> %s", (seconds, expected) => {
    expect(formatClockDuration(seconds)).toBe(expected);
  });

  it.each([-5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])("treats %s as zero", (n) => {
    expect(formatClockDuration(n)).toBe("00:00:00");
  });
});

describe("formatOrdinalRank", () => {
  it.each([
    [1, "1st"],
    [2, "2nd"],
    [3, "3rd"],
    [4, "4th"],
    [10, "10th"],
    [11, "11th"],
    [12, "12th"],
    [13, "13th"],
    [14, "14th"],
    [21, "21st"],
    [22, "22nd"],
    [23, "23rd"],
    [100, "100th"],
    [101, "101st"],
    [111, "111th"],
    [112, "112th"],
    [113, "113th"],
    [121, "121st"],
    [1000, "1,000th"],
    [1001, "1,001st"],
    [11011, "11,011th"],
    [19867, "19,867th"],
    [1_000_000, "1,000,000th"],
  ])("%d -> %s", (rank, expected) => {
    expect(formatOrdinalRank(rank)).toBe(expected);
  });

  it("floors fractions and clamps negatives to 0th", () => {
    expect(formatOrdinalRank(3.9)).toBe("3rd");
    expect(formatOrdinalRank(-4)).toBe("0th");
  });
});

describe("formatRelativeTime", () => {
  const NOW = Date.UTC(2026, 10, 29, 12);
  const ago = (seconds: number) => formatRelativeTime(NOW - seconds * 1000, NOW);

  it.each([
    [0, "just now"],
    [59, "just now"],
    [60, "1 minute ago"],
    [119, "1 minute ago"],
    [120, "2 minutes ago"],
    [3599, "59 minutes ago"],
    [3600, "1 hour ago"],
    [7200, "2 hours ago"],
    [86_399, "23 hours ago"],
    [86_400, "1 day ago"],
    [172_800, "2 days ago"],
    [29 * 86_400, "29 days ago"],
    [30 * 86_400, "1 month ago"],
    [60 * 86_400, "2 months ago"],
    [364 * 86_400, "12 months ago"],
    [365 * 86_400, "1 year ago"],
    [730 * 86_400, "2 years ago"],
  ])("%d seconds ago -> %s", (seconds, expected) => {
    expect(ago(seconds)).toBe(expected);
  });

  it("treats future timestamps as just now", () => {
    expect(formatRelativeTime(NOW + 5000, NOW)).toBe("just now");
    expect(formatRelativeTime(NOW + 10 * DAY, NOW)).toBe("just now");
  });

  it("treats non-finite input as just now", () => {
    expect(formatRelativeTime(Number.NaN, NOW)).toBe("just now");
    expect(formatRelativeTime(NOW, Number.NaN)).toBe("just now");
  });
});

describe("formatJoinDate (UTC)", () => {
  it.each([
    [Date.UTC(2025, 2, 28, 0, 0, 0, 0), "28 Mar 2025"],
    [Date.UTC(2025, 2, 28, 23, 59, 59, 999), "28 Mar 2025"],
    [Date.UTC(2025, 2, 29, 0, 0, 0, 0), "29 Mar 2025"],
    [Date.UTC(2025, 0, 1, 0, 0, 0, 0), "1 Jan 2025"],
    [Date.UTC(2024, 11, 31, 23, 59, 59, 999), "31 Dec 2024"],
    [Date.UTC(2024, 1, 29, 12), "29 Feb 2024"],
    [1743197253229, "28 Mar 2025"],
  ])("%d -> %s", (ms, expected) => {
    expect(formatJoinDate(ms)).toBe(expected);
  });

  it("does not depend on the process time zone", () => {
    const original = process.env.TZ;
    try {
      process.env.TZ = "Pacific/Kiritimati"; // UTC+14
      expect(formatJoinDate(Date.UTC(2025, 2, 28, 23, 59))).toBe("28 Mar 2025");
      process.env.TZ = "Pacific/Pago_Pago"; // UTC-11
      expect(formatJoinDate(Date.UTC(2025, 2, 29, 0, 1))).toBe("29 Mar 2025");
    } finally {
      if (original === undefined) delete process.env.TZ;
      else process.env.TZ = original;
    }
  });
});

describe("heatmapStep", () => {
  it("uses the documented step starts", () => {
    expect(HEATMAP_STEP_STARTS).toEqual([1, 5, 10, 20]);
  });

  it.each([
    [null, 0],
    [0, 0],
    [-3, 0],
    [Number.NaN, 0],
    [0.5, 0],
    [1, 1],
    [4, 1],
    [4.9, 1],
    [5, 2],
    [9, 2],
    [10, 3],
    [19, 3],
    [20, 4],
    [21, 4],
    [10_000, 4],
  ])("%s tests -> step %d", (count, step) => {
    expect(heatmapStep(count)).toBe(step);
  });
});

describe("small formatters", () => {
  it("formatWholePercent rounds and survives NaN", () => {
    expect(formatWholePercent(96.35)).toBe("96%");
    expect(formatWholePercent(99.5)).toBe("100%");
    expect(formatWholePercent(Number.NaN)).toBe("0%");
    expect(formatWholePercent(Number.POSITIVE_INFINITY)).toBe("0%");
  });

  it("formatStreakDays pluralises and shows - when unknown", () => {
    expect(formatStreakDays(null)).toBe("-");
    expect(formatStreakDays(Number.NaN)).toBe("-");
    expect(formatStreakDays(0)).toBe("0 days");
    expect(formatStreakDays(1)).toBe("1 day");
    expect(formatStreakDays(12)).toBe("12 days");
    expect(formatStreakDays(-4)).toBe("0 days");
    expect(formatStreakDays(2.9)).toBe("2 days");
  });

  it("formatXpCaption uses thousands separators", () => {
    expect(formatXpCaption(648, 5000)).toBe("648 / 5,000 xp");
    expect(formatXpCaption(0, 100)).toBe("0 / 100 xp");
  });
});

describe("formatLeaderboardPercent", () => {
  it("shows two decimals", () => {
    expect(formatLeaderboardPercent(19867, 545480)).toBe("top 3.64%");
    expect(formatLeaderboardPercent(1, 2)).toBe("top 50.00%");
    expect(formatLeaderboardPercent(5, 5)).toBe("top 100.00%");
  });

  it("floors tiny shares at 0.01%", () => {
    expect(formatLeaderboardPercent(1, 1_000_000)).toBe("top 0.01%");
  });

  it.each([
    [0, 10],
    [-1, 10],
    [11, 10],
    [1, 0],
    [1, -5],
    [Number.NaN, 10],
    [1, Number.NaN],
    [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY],
  ])("is null for rank %s of %s", (rank, total) => {
    expect(formatLeaderboardPercent(rank, total)).toBeNull();
  });
});

describe("levelXp", () => {
  it("derives xp inside the level from progress and span", () => {
    expect(levelXp(648 / 5000, 5000)).toEqual({ current: 648, total: 5000 });
    expect(levelXp(0, 100)).toEqual({ current: 0, total: 100 });
    expect(levelXp(1, 100)).toEqual({ current: 100, total: 100 });
  });

  it("clamps out-of-range progress", () => {
    expect(levelXp(-1, 100)).toEqual({ current: 0, total: 100 });
    expect(levelXp(7, 100)).toEqual({ current: 100, total: 100 });
  });

  it("is null when the span or progress is unusable", () => {
    expect(levelXp(0.5, 0)).toBeNull();
    expect(levelXp(0.5, -10)).toBeNull();
    expect(levelXp(0.5, Number.NaN)).toBeNull();
    expect(levelXp(Number.NaN, 100)).toBeNull();
  });
});

describe("formatLastTestTime", () => {
  const ts = Date.UTC(2026, 10, 27, 10);
  it("shows the absolute UTC date while now is unknown (matches server and client)", () => {
    expect(formatLastTestTime(ts, null)).toBe("27 Nov 2026");
  });

  it("shows relative time once now is known", () => {
    expect(formatLastTestTime(ts, ts + 2 * DAY)).toBe("2 days ago");
    expect(formatLastTestTime(ts, ts)).toBe("just now");
  });

  it("treats now = 0 as known, not as null", () => {
    expect(formatLastTestTime(ts, 0)).toBe("just now");
  });
});

describe("splitIntoWeeks", () => {
  // Wednesday 25 Nov 2026.
  const LAST = Date.UTC(2026, 10, 25);
  const days = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

  it("returns nothing for no days", () => {
    expect(splitIntoWeeks([], LAST)).toEqual([]);
  });

  // Regression: a first day that is not on the week's first weekday used to get no column, so the
  // leading partial week was dropped (and a single mid-week day gave []).
  it("makes 7-slot columns, enough to hold every day, padded only at the ends", () => {
    const weeks = splitIntoWeeks(days(372), LAST);
    const firstDay = LAST - 371 * DAY;
    const leading = new Date(firstDay).getUTCDay();
    expect(weeks).toHaveLength(Math.ceil((leading + 372) / 7));
    for (const week of weeks) expect(week).toHaveLength(7);
    const flat = weeks.flat();
    expect(flat.filter((c) => c !== null)).toHaveLength(372);
    expect(flat.slice(0, leading).every((c) => c === null)).toBe(true);
    expect(flat.slice(leading, leading + 372).every((c) => c !== null)).toBe(true);
    expect(flat.slice(leading + 372).every((c) => c === null)).toBe(true);
  });

  it("puts the last day in the last column on its own weekday", () => {
    const weeks = splitIntoWeeks(days(372), LAST);
    const lastWeek = weeks[weeks.length - 1]!;
    const lastCell = lastWeek.filter((c) => c !== null).at(-1);
    expect(lastCell).toEqual({ dateMs: LAST, count: 372 });
    expect(lastWeek.indexOf(lastCell!)).toBe(3); // Sunday-first: Wednesday is row 3
  });

  it("puts every day on the right weekday row in UTC (Sunday first)", () => {
    for (const cell of splitIntoWeeks(days(372), LAST).flatMap((w) => w.map((cell, row) => ({ cell, row })))) {
      if (!cell.cell) continue;
      expect(new Date(cell.cell.dateMs).getUTCDay()).toBe(cell.row);
    }
  });

  it("supports Monday-first columns", () => {
    const weeks = splitIntoWeeks(days(100), LAST, 1);
    for (const week of weeks) {
      week.forEach((cell, row) => {
        if (cell) expect((new Date(cell.dateMs).getUTCDay() + 6) % 7).toBe(row);
      });
    }
    const lastWeek = weeks[weeks.length - 1]!;
    expect(lastWeek.indexOf(lastWeek.filter(Boolean).at(-1)!)).toBe(2); // Wednesday
  });

  it("keeps dates consecutive and counts in order, preserving nulls", () => {
    const values = [null, 4, null, 9, 0, 2, null];
    const cells = splitIntoWeeks(values, LAST).flat().filter((c) => c !== null);
    expect(cells.map((c) => c!.count)).toEqual(values);
    cells.forEach((c, i) => expect(c!.dateMs).toBe(LAST - (values.length - 1 - i) * DAY));
  });

  it("keeps dates consecutive and counts in order when the data starts on a Sunday", () => {
    const values = [null, 4, null, 9, 0, 2, null, 5, 1];
    const last = Date.UTC(2026, 10, 22) + (values.length - 1) * DAY; // first day is a Sunday
    const cells = splitIntoWeeks(values, last).flat().filter((c) => c !== null);
    expect(cells.map((c) => c!.count)).toEqual(values);
    cells.forEach((c, i) => expect(c!.dateMs).toBe(last - (values.length - 1 - i) * DAY));
  });

  it("keeps a single mid-week day", () => {
    expect(splitIntoWeeks([1], LAST)).toHaveLength(1);
  });

  it("uses a single column when seven days start on a Sunday", () => {
    // Sunday start, 7 days: exactly one full column.
    const sunday = Date.UTC(2026, 10, 22);
    const weeks = splitIntoWeeks(days(7), sunday + 6 * DAY);
    expect(weeks).toHaveLength(1);
    expect(weeks[0]!.every((c) => c !== null)).toBe(true);
  });

  it("is stable across a UTC day boundary regardless of local time zone", () => {
    const original = process.env.TZ;
    try {
      process.env.TZ = "Pacific/Kiritimati";
      const weeks = splitIntoWeeks(days(14), LAST);
      for (const [row, cell] of weeks.flatMap((w) => w.map((c, r) => [r, c] as const))) {
        if (cell) expect(new Date(cell.dateMs).getUTCDay()).toBe(row);
      }
    } finally {
      if (original === undefined) delete process.env.TZ;
      else process.env.TZ = original;
    }
  });
});
