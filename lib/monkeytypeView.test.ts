import { describe, expect, it } from "vitest";
import { MONKEYTYPE_PROFILE_URL } from "@/lib/monkeytype";
import { splitIntoWeeks, type HeatmapWeek } from "@/lib/monkeytypeFormat";
import {
  CHART,
  HEATMAP_MIN_LABEL_GAP,
  HEATMAP_WEEKS,
  buildChart,
  chartSummary,
  chartTableRows,
  chartX,
  chartXLabelIndices,
  chartY,
  chartYMax,
  errorMarksPath,
  heatmapAriaLabel,
  heatmapMonthLabels,
  heatmapSummaryText,
  lastTestHeading,
  linePath,
  pbCellLabel,
  pbSpokenLabel,
  profileUrlOf,
  secondsWithErrors,
  selectHeatmapWeeks,
  summariseHeatmap,
} from "@/lib/monkeytypeView";
import type { AppActivity, AppPb } from "@/types/monkeytypeApp";

const DAY = 86_400_000;
const LAST_DAY = Date.UTC(2026, 10, 25);

function activity(overrides: Partial<AppActivity> & { days?: (number | null)[] } = {}): AppActivity {
  const days = overrides.days ?? Array.from({ length: 372 }, (_, i) => (i % 4 === 0 ? null : (i % 9) + 1));
  return {
    lastDay: overrides.lastDay ?? LAST_DAY,
    days,
    total: overrides.total ?? days.reduce<number>((sum, d) => sum + (d ?? 0), 0),
  };
}

describe("selectHeatmapWeeks", () => {
  it("returns the latest 26 weeks ending on the last day", () => {
    const weeks = selectHeatmapWeeks(activity());
    expect(HEATMAP_WEEKS).toBe(26);
    expect(weeks).toHaveLength(26);
    const lastWeek = weeks[25]!;
    expect(lastWeek.filter((c) => c !== null).at(-1)?.dateMs).toBe(LAST_DAY);
  });

  it("returns whole Sunday-first columns, consecutive in time", () => {
    const weeks = selectHeatmapWeeks(activity());
    for (const week of weeks) expect(week).toHaveLength(7);
    expect(weeks[0]![0]).not.toBeNull();
    expect(new Date(weeks[0]![0]!.dateMs).getUTCDay()).toBe(0);
    const starts = weeks.map((w) => w.find((c) => c !== null)!.dateMs);
    starts.forEach((start) => expect(new Date(start).getUTCDay()).toBe(0));
    starts.slice(1).forEach((start, i) => expect(start - starts[i]!).toBe(7 * DAY));
  });

  it("honours a custom count and returns [] for zero or negative", () => {
    expect(selectHeatmapWeeks(activity(), 4)).toHaveLength(4);
    expect(selectHeatmapWeeks(activity(), 0)).toEqual([]);
    expect(selectHeatmapWeeks(activity(), -3)).toEqual([]);
  });

  it("returns everything when fewer weeks exist than asked", () => {
    const short = activity({ days: [1, 2, 3, 4, 5, 6, 7], lastDay: Date.UTC(2026, 10, 28) });
    expect(selectHeatmapWeeks(short, 26)).toHaveLength(1);
  });
});

describe("heatmapMonthLabels", () => {
  const weeks = selectHeatmapWeeks(activity());

  it("never places two labels closer than the minimum gap", () => {
    for (const gap of [1, HEATMAP_MIN_LABEL_GAP, 5, 10]) {
      const labels = heatmapMonthLabels(weeks, gap);
      labels.slice(1).forEach((label, i) => expect(label.column - labels[i]!.column).toBeGreaterThanOrEqual(gap));
    }
  });

  it("uses three-letter lowercase names at columns inside the grid, in increasing order", () => {
    const labels = heatmapMonthLabels(weeks);
    expect(labels.length).toBeGreaterThan(3);
    for (const label of labels) {
      expect(label.label).toMatch(/^[a-z]{3}$/);
      expect(label.column).toBeGreaterThanOrEqual(0);
      expect(label.column).toBeLessThan(weeks.length);
    }
    labels.slice(1).forEach((label, i) => expect(label.column).toBeGreaterThan(labels[i]!.column));
  });

  it("labels a month at the first column in which it appears", () => {
    // Weeks starting Sun 2026-06-28 ... : a hand-built 8-week run.
    const run = splitIntoWeeks(Array.from({ length: 56 }, () => 1), Date.UTC(2026, 7, 22), 0);
    const labels = heatmapMonthLabels(run, 1);
    const firstMonths = run.map((w) => new Date(w.find((c) => c)!.dateMs).getUTCMonth());
    labels.forEach((l) => {
      expect(firstMonths[l.column]).not.toBe(firstMonths[l.column - 1]);
    });
  });

  it("returns nothing for no weeks and ignores all-empty columns", () => {
    expect(heatmapMonthLabels([])).toEqual([]);
    const blank: HeatmapWeek[] = [new Array(7).fill(null), new Array(7).fill(null)];
    expect(heatmapMonthLabels(blank)).toEqual([]);
  });
});

describe("summariseHeatmap", () => {
  it("totals exactly the shown cells, not the all-time count", () => {
    const act = activity();
    const weeks = selectHeatmapWeeks(act);
    const shown = weeks.flat().reduce((sum, c) => sum + (c?.count ?? 0), 0);
    const summary = summariseHeatmap(weeks);
    expect(summary.total).toBe(shown);
    expect(summary.total).toBeLessThan(act.total);
    expect(summary.activeDays).toBe(weeks.flat().filter((c) => c && (c.count ?? 0) > 0).length);
    expect(summary.busiest).toBe(Math.max(...weeks.flat().map((c) => c?.count ?? 0)));
  });

  it("is all zero for an empty heatmap", () => {
    expect(summariseHeatmap([])).toEqual({ total: 0, activeDays: 0, busiest: 0 });
    expect(summariseHeatmap(selectHeatmapWeeks(activity({ days: new Array(372).fill(null) })))).toEqual({
      total: 0,
      activeDays: 0,
      busiest: 0,
    });
  });

  it("ignores zero and negative counts", () => {
    const week: HeatmapWeek = [{ dateMs: 1, count: 0 }, { dateMs: 2, count: -4 }, { dateMs: 3, count: 3 }, null, null, null, null];
    expect(summariseHeatmap([week])).toEqual({ total: 3, activeDays: 1, busiest: 3 });
  });
});

describe("heatmap text", () => {
  it("pluralises the summary", () => {
    expect(heatmapSummaryText({ total: 1, activeDays: 1, busiest: 1 }, 26)).toBe("1 test in the last 26 weeks");
    expect(heatmapSummaryText({ total: 0, activeDays: 0, busiest: 0 }, 26)).toBe("0 tests in the last 26 weeks");
    expect(heatmapSummaryText({ total: 1234, activeDays: 9, busiest: 40 }, 26)).toBe("1,234 tests in the last 26 weeks");
  });

  it("adds active days and the busiest day to the aria label", () => {
    expect(heatmapAriaLabel({ total: 412, activeDays: 61, busiest: 38 }, 26)).toBe(
      "412 tests in the last 26 weeks, 61 active days, busiest day 38 tests",
    );
    expect(heatmapAriaLabel({ total: 1, activeDays: 1, busiest: 1 }, 26)).toBe(
      "1 test in the last 26 weeks, 1 active day, busiest day 1 test",
    );
  });
});

// ---------------------------------------------------------------------------
// Chart
// ---------------------------------------------------------------------------

type Series = { wpm: number[]; burst: number[]; err: number[] };
const series = (wpm: number[], burst: number[] = wpm, err: number[] = wpm.map(() => 0)): Series => ({ wpm, burst, err });

const SERIES_CASES: Array<[string, Series]> = [
  ["typical", series([140, 150, 155, 160, 148], [150, 160, 165, 170, 158], [0, 1, 0, 0, 2])],
  ["flat zero", series([0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0])],
  ["flat constant", series([100, 100, 100], [100, 100, 100], [0, 0, 0])],
  ["single point", series([120], [130], [1])],
  ["two points", series([120, 80], [130, 90], [0, 0])],
  ["spiky", series([0, 2000, 0, 1999, 1, 400, 0], [2000, 0, 2000, 0, 2000, 0, 2000], [0, 1000, 0, 1000, 1, 0, 0])],
  ["empty", series([], [], [])],
  ["max length", series(Array(600).fill(150), Array(600).fill(160), Array(600).fill(0))],
  ["non-finite sneaking through", series([Number.NaN, Number.POSITIVE_INFINITY, 50], [10, -5, Number.NaN], [Number.NaN, 0, 1])],
];

/** Every number in an SVG path string. */
const numbersIn = (path: string): number[] => (path.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);

describe("chart geometry", () => {
  it.each(SERIES_CASES)("%s: no NaN, Infinity or undefined in any emitted path or label", (_name, s) => {
    const chart = buildChart(s);
    const text = JSON.stringify(chart) + [chart.wpmPath, chart.rawPath, chart.errorPath].join(" ");
    expect(text).not.toMatch(/NaN|Infinity|undefined|null/);
    expect(Number.isFinite(chart.yMax)).toBe(true);
  });

  it.each(SERIES_CASES)("%s: lines stay inside the plot box", (_name, s) => {
    const chart = buildChart(s);
    for (const path of [chart.wpmPath, chart.rawPath]) {
      const nums = numbersIn(path);
      for (let i = 0; i < nums.length; i += 2) {
        expect(nums[i]).toBeGreaterThanOrEqual(CHART.plotLeft);
        expect(nums[i]).toBeLessThanOrEqual(CHART.plotRight);
        expect(nums[i + 1]).toBeGreaterThanOrEqual(CHART.plotTop);
        expect(nums[i + 1]).toBeLessThanOrEqual(CHART.plotBottom);
      }
    }
  });

  it.each(SERIES_CASES)("%s: error marks and labels stay inside the chart box", (_name, s) => {
    const chart = buildChart(s);
    const nums = numbersIn(chart.errorPath);
    for (let i = 0; i < nums.length; i += 2) {
      expect(nums[i]).toBeGreaterThanOrEqual(0);
      expect(nums[i]).toBeLessThanOrEqual(CHART.width);
      expect(nums[i + 1]).toBeGreaterThanOrEqual(0);
      expect(nums[i + 1]).toBeLessThanOrEqual(CHART.height);
    }
    for (const line of chart.gridlines) {
      expect(line.y).toBeGreaterThanOrEqual(CHART.plotTop);
      expect(line.y).toBeLessThanOrEqual(CHART.plotBottom);
    }
    for (const label of chart.xLabels) {
      expect(label.x).toBeGreaterThanOrEqual(CHART.plotLeft);
      expect(label.x).toBeLessThanOrEqual(CHART.plotRight);
    }
  });

  it("makes the axis a multiple of 20, at least 20, covering the larger of wpm and raw", () => {
    expect(chartYMax(series([]))).toBe(20);
    expect(chartYMax(series([0]))).toBe(20);
    expect(chartYMax(series([20]))).toBe(20);
    expect(chartYMax(series([21]))).toBe(40);
    expect(chartYMax(series([160]))).toBe(160);
    expect(chartYMax(series([160], [161]))).toBe(180);
    expect(chartYMax(series([Number.NaN, 30]))).toBe(40);
  });

  it("lays out gridlines at 0, half and full, bottom to top", () => {
    const chart = buildChart(series([150]));
    expect(chart.yMax).toBe(160);
    expect(chart.gridlines.map((g) => g.label)).toEqual(["0", "80", "160"]);
    expect(chart.gridlines.map((g) => g.y)).toEqual([CHART.plotBottom, (CHART.plotBottom + CHART.plotTop) / 2, CHART.plotTop]);
  });

  it("maps values linearly and clamps outside the axis", () => {
    expect(chartY(0, 100)).toBe(CHART.plotBottom);
    expect(chartY(100, 100)).toBe(CHART.plotTop);
    expect(chartY(500, 100)).toBe(CHART.plotTop);
    expect(chartY(-5, 100)).toBe(CHART.plotBottom);
    expect(chartY(Number.NaN, 100)).toBe(CHART.plotBottom);
    expect(chartX(0, 5)).toBe(CHART.plotLeft);
    expect(chartX(4, 5)).toBe(CHART.plotRight);
    expect(chartX(0, 1)).toBe((CHART.plotLeft + CHART.plotRight) / 2);
    expect(chartX(0, 0)).toBe((CHART.plotLeft + CHART.plotRight) / 2);
  });

  it("draws a single point as a zero-length segment and nothing for no points", () => {
    expect(linePath([120], 160)).toMatch(/^M(\S+ \S+) L\1$/);
    expect(linePath([], 160)).toBe("");
  });

  it("emits one move plus one line per point", () => {
    const path = linePath([1, 2, 3, 4], 20);
    expect(path.match(/M/g)).toHaveLength(1);
    expect(path.match(/L/g)).toHaveLength(3);
  });

  it("draws one cross per second with errors and none when error free", () => {
    expect(errorMarksPath([0, 0, 0])).toBe("");
    expect(errorMarksPath([0, 2, 0, 1]).match(/M/g)).toHaveLength(4); // two crosses, two strokes each
    expect(errorMarksPath([Number.NaN, -1])).toBe("");
  });

  it("labels the first, middle and last second without repeats", () => {
    expect(chartXLabelIndices(0)).toEqual([]);
    expect(chartXLabelIndices(1)).toEqual([0]);
    expect(chartXLabelIndices(2)).toEqual([0, 1]);
    expect(chartXLabelIndices(3)).toEqual([0, 1, 2]);
    expect(chartXLabelIndices(15)).toEqual([0, 7, 14]);
    const labels = buildChart(series(Array(15).fill(100))).xLabels;
    expect(labels.map((l) => l.label)).toEqual(["1s", "8", "15s"]);
    expect(labels.map((l) => l.anchor)).toEqual(["start", "middle", "end"]);
  });

  it("anchors a lone label at the start", () => {
    expect(buildChart(series([100])).xLabels).toEqual([{ x: 136, label: "1s", anchor: "start" }]);
  });
});

describe("chart text", () => {
  const s = series([140, 160, 148], [150, 170, 158], [0, 2, 1]);

  it("summarises start, peak, end and error seconds", () => {
    expect(chartSummary(s)).toBe(
      "Words per minute over 3 seconds: starts at 140, peaks at 160, ends at 148. Errors in 2 seconds.",
    );
  });

  it("handles no errors, one error second, one point and no data", () => {
    expect(chartSummary(series([100, 90]))).toContain("No errors.");
    expect(chartSummary(series([100, 90], [100, 90], [0, 4]))).toContain("Errors in 1 second.");
    expect(chartSummary(series([100]))).toContain("over 1 second:");
    expect(chartSummary(series([]))).toBe("No per-second data for the last test.");
  });

  it("counts seconds with errors", () => {
    expect(secondsWithErrors([0, 3, 0, 1])).toBe(2);
    expect(secondsWithErrors([])).toBe(0);
  });

  it("builds one table row per second that mirrors the series", () => {
    const rows = chartTableRows(s);
    expect(rows).toEqual([
      { second: 1, wpm: "140", raw: "150", errors: 0 },
      { second: 2, wpm: "160", raw: "170", errors: 2 },
      { second: 3, wpm: "148", raw: "158", errors: 1 },
    ]);
    expect(chartTableRows(series([]))).toEqual([]);
  });

  it("agrees between the summary, the table and the series length", () => {
    const long = series(Array.from({ length: 30 }, (_, i) => 100 + i), Array.from({ length: 30 }, (_, i) => 110 + i), Array.from({ length: 30 }, (_, i) => (i % 5 === 0 ? 1 : 0)));
    const rows = chartTableRows(long);
    expect(rows).toHaveLength(long.wpm.length);
    expect(chartSummary(long)).toContain(`over ${rows.length} seconds`);
    expect(rows.filter((r) => r.errors > 0)).toHaveLength(secondsWithErrors(long.err));
    expect(chartSummary(long)).toContain(`Errors in ${secondsWithErrors(long.err)} seconds.`);
  });
});

describe("personal best labels", () => {
  const pb: AppPb = { wpm: 161.6, accuracy: 99.6, raw: 165, consistency: 90, achievedAt: 1 };

  it("labels cells", () => {
    expect(pbCellLabel("time", "15")).toBe("15s");
    expect(pbCellLabel("words", "100")).toBe("100w");
  });

  it("speaks a present personal best with rounded wpm and accuracy", () => {
    expect(pbSpokenLabel("time", "15", pb)).toBe("15 seconds personal best: 162 words per minute, 100 percent accuracy");
    expect(pbSpokenLabel("words", "10", pb)).toBe("10 words personal best: 162 words per minute, 100 percent accuracy");
  });

  it("speaks a missing personal best", () => {
    expect(pbSpokenLabel("time", "120", null)).toBe("120 seconds: no personal best");
    expect(pbSpokenLabel("words", "25", null)).toBe("25 words: no personal best");
  });
});

describe("misc view helpers", () => {
  it("heads the last test with mode and setting", () => {
    expect(lastTestHeading({ mode: "time", mode2: "15" })).toBe("time 15");
  });

  it("links to the loaded profile, or the known one when unavailable", () => {
    expect(profileUrlOf({ status: "unavailable", reason: "upstream" })).toBe(MONKEYTYPE_PROFILE_URL);
    expect(profileUrlOf({ status: "unavailable", reason: "no-key" })).toBe(MONKEYTYPE_PROFILE_URL);
  });
});
