// Pure view geometry and spoken strings for the Monkeytype phone app. No DOM, no clock.
import { MONKEYTYPE_PROFILE_URL, formatWpm } from "@/lib/monkeytype";
import { splitIntoWeeks, type HeatmapWeek } from "@/lib/monkeytypeFormat";
import type { AppActivity, AppLastTest, AppPb, MonkeytypeAppData, PbTimeMode2, PbWordsMode2 } from "@/types/monkeytypeApp";

// ---------------------------------------------------------------------------
// Personal bests
// ---------------------------------------------------------------------------

export type PbKind = "time" | "words";

export const PB_TIME_MODES: readonly PbTimeMode2[] = ["15", "30", "60", "120"];
export const PB_WORDS_MODES: readonly PbWordsMode2[] = ["10", "25", "50", "100"];

/** "15s" / "10w". */
export function pbCellLabel(kind: PbKind, mode2: string): string {
  return `${mode2}${kind === "time" ? "s" : "w"}`;
}

/** "15 seconds personal best: 162 words per minute, 100 percent accuracy" or "120 seconds: no personal best". */
export function pbSpokenLabel(kind: PbKind, mode2: string, pb: AppPb | null): string {
  const unit = kind === "time" ? "seconds" : "words";
  if (!pb) return `${mode2} ${unit}: no personal best`;
  const accuracy = Math.round(pb.accuracy);
  return `${mode2} ${unit} personal best: ${formatWpm(pb.wpm)} words per minute, ${accuracy} percent accuracy`;
}

// ---------------------------------------------------------------------------
// Heatmap
// ---------------------------------------------------------------------------

export const HEATMAP_WEEKS = 26;
/** Month labels closer than this many columns to the previous one are dropped. */
export const HEATMAP_MIN_LABEL_GAP = 3;

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** The latest `count` week columns (Sunday first), ending on the activity's last day. */
export function selectHeatmapWeeks(activity: AppActivity, count: number = HEATMAP_WEEKS): HeatmapWeek[] {
  const weeks = splitIntoWeeks(activity.days, activity.lastDay, 0);
  return count > 0 ? weeks.slice(-count) : [];
}

export interface HeatmapMonthLabel {
  /** Index of the week column the label sits over. */
  column: number;
  label: string;
}

function weekMonth(week: HeatmapWeek): number | null {
  const first = week.find((cell) => cell !== null);
  return first ? new Date(first.dateMs).getUTCMonth() : null;
}

/** A three-letter label at the first column of each month, dropping ones too close to the previous label. */
export function heatmapMonthLabels(weeks: readonly HeatmapWeek[], minGap: number = HEATMAP_MIN_LABEL_GAP): HeatmapMonthLabel[] {
  const labels: HeatmapMonthLabel[] = [];
  let previousMonth: number | null = null;
  let lastLabelColumn = -Infinity;
  weeks.forEach((week, column) => {
    const month = weekMonth(week);
    if (month === null || month === previousMonth) return;
    previousMonth = month;
    if (column - lastLabelColumn < minGap) return;
    lastLabelColumn = column;
    labels.push({ column, label: MONTHS[month] ?? "" });
  });
  return labels;
}

export interface HeatmapSummary {
  total: number;
  activeDays: number;
  busiest: number;
}

/** Totals over the displayed cells only (not the all-time count). */
export function summariseHeatmap(weeks: readonly HeatmapWeek[]): HeatmapSummary {
  let total = 0;
  let activeDays = 0;
  let busiest = 0;
  for (const week of weeks) {
    for (const cell of week) {
      if (!cell || cell.count === null || cell.count <= 0) continue;
      total += cell.count;
      activeDays += 1;
      busiest = Math.max(busiest, cell.count);
    }
  }
  return { total, activeDays, busiest };
}

/** "412 tests in the last 26 weeks". */
export function heatmapSummaryText(summary: HeatmapSummary, weekCount: number): string {
  const tests = summary.total === 1 ? "test" : "tests";
  return `${summary.total.toLocaleString("en-US")} ${tests} in the last ${weekCount} weeks`;
}

/** The summary plus "61 active days, busiest day 38 tests". */
export function heatmapAriaLabel(summary: HeatmapSummary, weekCount: number): string {
  const days = summary.activeDays === 1 ? "active day" : "active days";
  const tests = summary.busiest === 1 ? "test" : "tests";
  return `${heatmapSummaryText(summary, weekCount)}, ${summary.activeDays} ${days}, busiest day ${summary.busiest} ${tests}`;
}

// ---------------------------------------------------------------------------
// Last-test chart
// ---------------------------------------------------------------------------

export const CHART = {
  width: 252,
  height: 96,
  plotLeft: 24,
  plotRight: 248,
  plotTop: 4,
  plotBottom: 78,
  /** Gridline labels end here. */
  yLabelX: 20,
  /** Centre line of the error marks. */
  errorY: 8,
  errorSize: 6,
  /** The wpm axis tops out at a multiple of this. */
  yStep: 20,
  /** Baseline offset so a label is centred on its gridline. */
  labelDy: 3,
  xLabelY: 90,
} as const;

export interface ChartGridline {
  y: number;
  label: string;
}

export interface ChartXLabel {
  x: number;
  label: string;
  anchor: "start" | "middle" | "end";
}

export interface ChartModel {
  yMax: number;
  gridlines: ChartGridline[];
  xLabels: ChartXLabel[];
  wpmPath: string;
  rawPath: string;
  /** One "x" per second with errors, as a single path. Empty when there are none. */
  errorPath: string;
}

type Series = NonNullable<AppLastTest["series"]>;

const round1 = (n: number): number => Math.round(n * 10) / 10;

/** Top of the wpm axis: the highest wpm or raw value rounded up to a multiple of 20 (at least 20). */
export function chartYMax(series: Series): number {
  let max = 0;
  for (const v of [...series.wpm, ...series.burst]) if (Number.isFinite(v) && v > max) max = v;
  return Math.max(CHART.yStep, Math.ceil(max / CHART.yStep) * CHART.yStep);
}

export function chartX(index: number, count: number): number {
  if (count <= 1) return round1((CHART.plotLeft + CHART.plotRight) / 2);
  return round1(CHART.plotLeft + (index * (CHART.plotRight - CHART.plotLeft)) / (count - 1));
}

export function chartY(value: number, yMax: number): number {
  const safe = Number.isFinite(value) ? Math.min(yMax, Math.max(0, value)) : 0;
  return round1(CHART.plotBottom - (safe / yMax) * (CHART.plotBottom - CHART.plotTop));
}

/** "M24 60 L25.2 58.1 ..." for one value per second; a single point is drawn as a zero-length segment. */
export function linePath(values: readonly number[], yMax: number): string {
  if (values.length === 0) return "";
  const points = values.map((v, i) => `${chartX(i, values.length)} ${chartY(v, yMax)}`);
  if (points.length === 1) return `M${points[0]} L${points[0]}`;
  return `M${points.join(" L")}`;
}

/** A 6px "x" centred on each second that has errors, on the strip at the top of the plot. */
export function errorMarksPath(err: readonly number[]): string {
  const half = CHART.errorSize / 2;
  const marks: string[] = [];
  err.forEach((count, i) => {
    if (!(count > 0)) return;
    const x = chartX(i, err.length);
    const y = CHART.errorY;
    marks.push(`M${round1(x - half)} ${y - half} L${round1(x + half)} ${y + half} M${round1(x - half)} ${y + half} L${round1(x + half)} ${y - half}`);
  });
  return marks.join(" ");
}

/** Indices of the first, middle and last second, without repeats. */
export function chartXLabelIndices(count: number): number[] {
  if (count <= 0) return [];
  return [...new Set([0, Math.floor((count - 1) / 2), count - 1])];
}

function xLabelFor(index: number, count: number): ChartXLabel {
  const second = index + 1;
  const isFirst = index === 0;
  const isLast = index === count - 1;
  return {
    x: chartX(index, count),
    label: isFirst || isLast ? `${second}s` : String(second),
    anchor: isFirst ? "start" : isLast ? "end" : "middle",
  };
}

/** Everything the SVG draws, from the per-second series. */
export function buildChart(series: Series): ChartModel {
  const yMax = chartYMax(series);
  const count = series.wpm.length;
  return {
    yMax,
    gridlines: [0, yMax / 2, yMax].map((value) => ({ y: chartY(value, yMax), label: String(value) })),
    xLabels: chartXLabelIndices(count).map((i) => xLabelFor(i, count)),
    wpmPath: linePath(series.wpm, yMax),
    rawPath: linePath(series.burst, yMax),
    errorPath: errorMarksPath(series.err),
  };
}

export function secondsWithErrors(err: readonly number[]): number {
  return err.filter((count) => count > 0).length;
}

/** "wpm over 15 seconds: starts at 140, peaks at 160, ends at 148. Errors in 4 seconds." */
export function chartSummary(series: Series): string {
  const { wpm, err } = series;
  if (wpm.length === 0) return "No per-second data for the last test.";
  const peak = Math.max(...wpm);
  const first = wpm[0] ?? 0;
  const last = wpm[wpm.length - 1] ?? 0;
  const errors = secondsWithErrors(err);
  const errorText = errors === 0 ? "No errors." : `Errors in ${errors} ${errors === 1 ? "second" : "seconds"}.`;
  return `Words per minute over ${wpm.length} ${wpm.length === 1 ? "second" : "seconds"}: starts at ${formatWpm(first)}, peaks at ${formatWpm(peak)}, ends at ${formatWpm(last)}. ${errorText}`;
}

export interface ChartTableRow {
  second: number;
  wpm: string;
  raw: string;
  errors: number;
}

/** Rows for the visually hidden data table that mirrors the chart. */
export function chartTableRows(series: Series): ChartTableRow[] {
  return series.wpm.map((value, i) => ({
    second: i + 1,
    wpm: formatWpm(value),
    raw: formatWpm(series.burst[i] ?? 0),
    errors: series.err[i] ?? 0,
  }));
}

/** "time 15": the mode and its setting. */
export function lastTestHeading(test: Pick<AppLastTest, "mode" | "mode2">): string {
  return `${test.mode} ${test.mode2}`;
}

/** Where "open in monkeytype" goes: the loaded profile's URL, or the known one when stats are unavailable. */
export function profileUrlOf(data: MonkeytypeAppData): string {
  return data.status === "ok" ? data.profileUrl : MONKEYTYPE_PROFILE_URL;
}
