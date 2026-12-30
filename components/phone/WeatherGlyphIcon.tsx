import type { ReactNode } from "react";
import { WEATHER } from "@/lib/phoneLayout";
import type { WeatherGlyph } from "@/types/weather";

const VIEWBOX = 16;
const { glyphColors: colors } = WEATHER;

/** Full-size cloud. */
const CLOUD = "M4.5 13 A3.5 3.5 0 0 1 4.2 6.1 A4.5 4.5 0 0 1 12.6 5.4 A3.8 3.8 0 0 1 12 13 Z";
/** Compact cloud (bottom at y 10), leaving room below for rain, snow or fog. */
const COMPACT_CLOUD = "M4.5 10 A3 3 0 0 1 4.3 4.1 A4 4 0 0 1 11.8 3.5 A3.3 3.3 0 0 1 11.4 10 Z";
/** Cloud for the lower right of a partly cloudy glyph. */
const SMALL_CLOUD = "M6.5 14 A2.8 2.8 0 0 1 6.4 8.6 A3.6 3.6 0 0 1 13 8.2 A3 3 0 0 1 12.6 14 Z";
const MOON = "M14 8.53A6 6 0 1 1 7.47 2 4.67 4.67 0 0 0 14 8.53z";

const round = { strokeLinecap: "round", fill: "none" } as const;

function Sun() {
  return (
    <>
      <circle cx="8" cy="8" r="3.4" fill={colors.sun} />
      <path
        d="M8 .8v1.8 M8 13.4v1.8 M.8 8h1.8 M13.4 8h1.8 M2.9 2.9l1.3 1.3 M11.8 11.8l1.3 1.3 M13.1 2.9l-1.3 1.3 M4.2 11.8l-1.3 1.3"
        stroke={colors.sun}
        strokeWidth="1.4"
        {...round}
      />
    </>
  );
}

function PartlyCloudy({ night }: { night: boolean }) {
  return (
    <>
      {night ? (
        <path d={MOON} transform="scale(.65)" fill={colors.moon} />
      ) : (
        <>
          <circle cx="5.5" cy="5.5" r="2.6" fill={colors.sun} />
          <path d="M5.5 .6v1.4 M.6 5.5h1.4 M2 2l1 1 M9 2l-1 1 M2 9l1-1" stroke={colors.sun} strokeWidth="1.2" {...round} />
        </>
      )}
      <path d={SMALL_CLOUD} fill={colors.cloud} stroke={colors.separator} strokeWidth="1" strokeLinejoin="round" />
    </>
  );
}

function Rain() {
  return (
    <>
      <path d={COMPACT_CLOUD} fill={colors.lightCloud} />
      <path d="M5 11.8l-.9 2.4 M8 11.8l-.9 2.4 M11 11.8l-.9 2.4" stroke={colors.rain} strokeWidth="1.3" {...round} />
    </>
  );
}

function Snow() {
  return (
    <>
      <path d={COMPACT_CLOUD} fill={colors.lightCloud} />
      <g fill={colors.cloud}>
        <circle cx="5" cy="12" r="1.05" />
        <circle cx="8" cy="14" r="1.05" />
        <circle cx="11" cy="12" r="1.05" />
      </g>
    </>
  );
}

function Thunderstorm() {
  return (
    <>
      <path d={COMPACT_CLOUD} fill={colors.stormCloud} />
      <path
        d="M8.8 8.6 L6.2 12.2 H8.2 L7.4 15.4 L10.8 11.2 H8.8 L9.8 8.6 Z"
        fill={colors.sun}
        stroke={colors.separator}
        strokeWidth=".6"
        strokeLinejoin="round"
      />
    </>
  );
}

function Fog() {
  return (
    <>
      <path d={COMPACT_CLOUD} fill={colors.lightCloud} />
      <path d="M3 12h10 M5 14.4h8" stroke={colors.fog} strokeWidth="1.3" {...round} />
    </>
  );
}

const SHAPES: Record<WeatherGlyph, () => ReactNode> = {
  sun: () => <Sun />,
  moon: () => <path d={MOON} fill={colors.moon} />,
  cloud: () => <path d={CLOUD} fill={colors.cloud} />,
  "partly-cloudy-day": () => <PartlyCloudy night={false} />,
  "partly-cloudy-night": () => <PartlyCloudy night />,
  rain: () => <Rain />,
  snow: () => <Snow />,
  thunderstorm: () => <Thunderstorm />,
  fog: () => <Fog />,
};

/**
 * One of the nine weather glyphs in a 16 x 16 box scaled to `size`. A `null` glyph is
 * the placeholder bar. Decorative: the widget's accessible name carries the meaning.
 */
export function WeatherGlyphIcon({ glyph, size }: { glyph: WeatherGlyph | null; size: number }) {
  const { placeholderBar: bar } = WEATHER;
  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${VIEWBOX} ${VIEWBOX}`}
      style={{ display: "block", width: size, height: size }}
    >
      {glyph === null ? (
        <rect
          x={(VIEWBOX - bar.width) / 2}
          y={(VIEWBOX - bar.height) / 2}
          width={bar.width}
          height={bar.height}
          rx={bar.height / 2}
          fill={bar.color}
        />
      ) : (
        SHAPES[glyph]()
      )}
    </svg>
  );
}
