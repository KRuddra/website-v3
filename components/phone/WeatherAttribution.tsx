"use client";

import type { CSSProperties } from "react";
import { WEATHER } from "@/lib/phoneLayout";
import { useWeatherState } from "./WeatherProvider";
import styles from "./phone.module.css";

const OPEN_METEO_URL = "https://open-meteo.com/";

/**
 * "Weather data by Open-Meteo", centred under the phone. Always laid out so its
 * space is reserved; it is only visible (and focusable) while live weather is shown,
 * since the placeholder has no data to credit.
 */
export function WeatherAttribution() {
  const live = useWeatherState().status === "live";
  const { attribution } = WEATHER;
  return (
    <p
      className={styles.attribution}
      data-live={live ? "true" : "false"}
      style={
        {
          "--fade-ms": `${WEATHER.fadeMs}ms`,
          marginTop: attribution.marginTop,
          fontSize: attribution.fontSize,
          lineHeight: `${attribution.lineHeight}px`,
          fontWeight: attribution.weight,
          color: attribution.color,
        } as CSSProperties
      }
    >
      <a
        className={`${styles.infoLink} ${styles.attributionLink}`}
        href={OPEN_METEO_URL}
        target="_blank"
        rel="noopener noreferrer"
        style={{ paddingTop: attribution.paddingY, paddingBottom: attribution.paddingY }}
      >
        Weather data by Open-Meteo
      </a>
    </p>
  );
}
