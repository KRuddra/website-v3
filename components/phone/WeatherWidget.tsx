"use client";

import type { CSSProperties } from "react";
import {
  WEATHER,
  WIDGET_SIZE,
  rectCenter,
  slotContentRect,
  slotLabelBaseline,
} from "@/lib/phoneLayout";
import { showsLocationArrow, toWeatherData } from "@/lib/weatherState";
import type { GridSlot, WeatherData } from "@/types/phone";
import { PhoneLabel } from "./PhoneLabel";
import { WeatherGlyphIcon } from "./WeatherGlyphIcon";
import { useWeatherSettled, useWeatherState } from "./WeatherProvider";
import { rectStyle } from "./rectStyle";
import styles from "./phone.module.css";

interface WeatherWidgetProps {
  slot: GridSlot;
  /** Shown on the server and on the first client render, and whenever weather is unavailable. */
  placeholder: WeatherData;
}

function textLine(top: number, fontSize: number, lineHeight: number, weight: number): CSSProperties {
  return { top, fontSize, lineHeight: `${lineHeight}px`, fontWeight: weight };
}

/**
 * The Weather widget. It is not a link, so the page's `TapTargets` keep supplying
 * its hover region and the dimming behaves exactly as before. The weather comes
 * from the nearest `WeatherProvider`.
 */
export function WeatherWidget({ slot, placeholder }: WeatherWidgetProps) {
  const weather = toWeatherData(useWeatherState(), placeholder, undefined, useWeatherSettled());
  const rect = slotContentRect(slot);
  const live = weather.status === "live";
  const night = live && !weather.isDay;

  return (
    <>
      <div
        style={
          {
            ...rectStyle(rect),
            overflow: "hidden",
            borderRadius: WIDGET_SIZE.radius,
            background: WEATHER.gradient,
            "--fade-ms": `${WEATHER.fadeMs}ms`,
          } as CSSProperties
        }
      >
        <div
          aria-hidden="true"
          className={styles.weatherNight}
          data-night={night ? "true" : "false"}
          style={{ background: WEATHER.nightGradient }}
        />
        <div
          // Live: the layer below carries the name, so this copy is hidden from assistive tech.
          role={live ? undefined : "img"}
          aria-label={live ? undefined : weather.accessibleName}
          aria-hidden={live ? true : undefined}
          data-placeholder={live ? undefined : "true"}
          data-hidden={live ? "true" : "false"}
          className={`${styles.weatherLayer} ${styles.weatherPlaceholder}`}
        >
          <WeatherContent weather={placeholder} />
        </div>
        {live && (
          // role "img" rather than "group": a graphic with a label makes its text presentational,
          // so the name is the one announcement instead of being read twice.
          <div role="img" aria-label={weather.accessibleName} className={`${styles.weatherLayer} ${styles.weatherLive}`}>
            <WeatherContent weather={weather} />
          </div>
        )}
        <StackDots />
      </div>
      <PhoneLabel centerX={rectCenter(rect).x} baseline={slotLabelBaseline(slot)}>
        Weather
      </PhoneLabel>
    </>
  );
}

/** The Smart Stack page dots: decoration, the same in every state. */
function StackDots() {
  const { dots } = WEATHER;
  return (
    <>
      {dots.tops.map((top, i) => (
        <span
          key={top}
          aria-hidden="true"
          style={{
            position: "absolute",
            left: dots.x,
            top,
            width: dots.size,
            height: dots.size,
            borderRadius: "50%",
            background: i === 0 ? dots.active : dots.inactive,
          }}
        />
      ))}
    </>
  );
}

/** Everything inside the widget except the dots, at fixed positions so no state changes any box. */
function WeatherContent({ weather }: { weather: WeatherData }) {
  const { arrow, city, temperature, condition, range, conditionGlyph, strip, hour } = WEATHER;
  const rightBlock = { right: WEATHER.rightInset, maxWidth: WEATHER.rightBlockMaxWidth, textAlign: "right" } as const;
  return (
    <>
      {/* The arrow means "your location": hidden when the city is the fallback, not the visitor's. */}
      {showsLocationArrow(weather.source) && (
        <svg
          aria-hidden="true"
          viewBox="0 0 8 8"
          style={{ position: "absolute", left: arrow.x, top: arrow.y, width: arrow.size, height: arrow.size }}
        >
          <path d="M7.5 0.5 L0.8 3.6 L3.6 4.4 L4.4 7.2 Z" fill={WEATHER.textColor} />
        </svg>
      )}
      <div
        className={`${styles.screenText} ${styles.weatherCut}`}
        style={{
          ...textLine(city.top, city.fontSize, city.lineHeight, city.weight),
          left: city.x,
          maxWidth: city.maxWidth,
          letterSpacing: city.letterSpacing,
        }}
      >
        {weather.city}
      </div>
      <div
        className={`${styles.screenText} ${styles.weatherCut} ${styles.weatherNumber}`}
        style={{
          ...textLine(temperature.top, temperature.fontSize, temperature.lineHeight, temperature.weight),
          left: temperature.x,
          maxWidth: temperature.maxWidth,
          letterSpacing: temperature.letterSpacing,
        }}
      >
        {weather.temperature}
      </div>

      {weather.conditionGlyph !== null && (
        <div style={{ position: "absolute", right: WEATHER.rightInset, top: conditionGlyph.top }}>
          <WeatherGlyphIcon glyph={weather.conditionGlyph} size={conditionGlyph.size} />
        </div>
      )}
      <div
        className={`${styles.screenText} ${styles.weatherCut}`}
        style={{
          ...textLine(condition.top, condition.fontSize, condition.lineHeight, condition.weight),
          ...rightBlock,
          color: WEATHER.softColor,
        }}
      >
        {weather.condition}
      </div>
      <div
        className={`${styles.screenText} ${styles.weatherCut} ${styles.weatherNumber}`}
        style={{
          ...textLine(range.top, range.fontSize, range.lineHeight, range.weight),
          ...rightBlock,
          color: WEATHER.softColor,
          whiteSpace: "pre",
        }}
      >
        {weather.range}
      </div>

      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          left: strip.x,
          top: strip.y,
          width: strip.width,
          height: strip.height,
          display: "grid",
          gridTemplateColumns: `repeat(${strip.columns}, minmax(0, 1fr))`,
        }}
      >
        {weather.hours.map((h, index) => (
          // Keyed by position: labels such as "00" can repeat across days.
          <div key={index} className={styles.weatherHourColumn}>
            <div
              className={`${styles.weatherHourItem} ${styles.weatherHourText}`}
              style={{ ...textLine(hour.timeTop, hour.timeFontSize, hour.timeLineHeight, 500), color: WEATHER.softColor }}
            >
              {h.label}
            </div>
            <div className={styles.weatherHourItem} style={{ top: hour.glyphTop }}>
              <WeatherGlyphIcon glyph={h.glyph} size={hour.glyphSize} />
            </div>
            <div
              className={`${styles.weatherHourItem} ${styles.weatherHourText} ${styles.weatherNumber}`}
              style={{
                ...textLine(hour.temperatureTop, hour.temperatureFontSize, hour.temperatureLineHeight, 600),
                letterSpacing: hour.temperatureLetterSpacing,
              }}
            >
              {h.temperature}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
