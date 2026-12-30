import { useId } from "react";
import { CHART, buildChart, chartSummary, chartTableRows } from "@/lib/monkeytypeView";
import type { AppLastTest } from "@/types/monkeytypeApp";
import styles from "./monkeytype.module.css";

type Series = NonNullable<AppLastTest["series"]>;

function ChartLegend() {
  return (
    <ul className={styles.chartLegend} aria-hidden="true">
      <li>
        <svg width="16" height="8" viewBox="0 0 16 8">
          <path d="M0 4 H16" className={styles.wpmLine} />
        </svg>
        wpm
      </li>
      <li>
        <svg width="16" height="8" viewBox="0 0 16 8">
          <path d="M0 4 H16" className={styles.rawLine} />
        </svg>
        raw
      </li>
      <li>
        <svg width="8" height="8" viewBox="0 0 8 8">
          <path d="M1 1 L7 7 M1 7 L7 1" className={styles.errorMark} />
        </svg>
        errors
      </li>
    </ul>
  );
}

function ChartTable({ series }: { series: Series }) {
  return (
    <table className={styles.srOnly}>
      <caption>Last test, per second</caption>
      <thead>
        <tr>
          <th scope="col">Second</th>
          <th scope="col">Words per minute</th>
          <th scope="col">Raw</th>
          <th scope="col">Errors</th>
        </tr>
      </thead>
      <tbody>
        {chartTableRows(series).map((row) => (
          <tr key={row.second}>
            <th scope="row">{row.second}</th>
            <td>{row.wpm}</td>
            <td>{row.raw}</td>
            <td>{row.errors}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** wpm and raw lines per second, with an "x" strip for seconds with errors. Needs a non-empty series. */
export function LastTestChart({ series }: { series: Series }) {
  const summaryId = useId();
  if (series.wpm.length === 0) return null;
  const chart = buildChart(series);
  return (
    <div className={styles.chart}>
      <p id={summaryId} className={styles.srOnly}>
        {chartSummary(series)}
      </p>
      <svg
        className={styles.chartSvg}
        width={CHART.width}
        height={CHART.height}
        viewBox={`0 0 ${CHART.width} ${CHART.height}`}
        role="img"
        aria-labelledby={summaryId}
      >
        {chart.gridlines.map((line) => (
          <g key={line.label}>
            <path d={`M${CHART.plotLeft} ${line.y} H${CHART.plotRight}`} className={styles.gridline} />
            <text x={CHART.yLabelX} y={line.y + CHART.labelDy} textAnchor="end" className={styles.axisSvgText}>
              {line.label}
            </text>
          </g>
        ))}
        {chart.xLabels.map((label) => (
          <text key={label.x} x={label.x} y={CHART.xLabelY} textAnchor={label.anchor} className={styles.axisSvgText}>
            {label.label}
          </text>
        ))}
        <path d={chart.rawPath} className={styles.rawLine} />
        <path d={chart.wpmPath} className={styles.wpmLine} />
        {chart.errorPath ? <path d={chart.errorPath} className={styles.errorMark} /> : null}
      </svg>
      <ChartLegend />
      <ChartTable series={series} />
    </div>
  );
}
