import { memo, useId, useMemo } from "react";
import { CENTRE_H, CLOCK_TOP, LockDigitError, STROKE, clockShapeSvg, layoutClock } from "@/lib/lockDigits";
import type { ClockLayout } from "@/lib/lockDigits";
import { LOCK_GLASS } from "@/lib/lockScreen";
import { BACK_LIT_EDGES, WallpaperBackShapes } from "./LockWallpaper";

interface LockClockProps {
  /** "10:57"; empty before the first client render. */
  text: string;
}

/** The layout, or null when the text has a character the numerals cannot draw. */
function layoutOrNull(text: string): ClockLayout | null {
  try {
    return layoutClock(text);
  } catch (error) {
    // An unexpected clock format: draw nothing rather than break the Lock Screen.
    if (error instanceof LockDigitError) return null;
    throw error;
  }
}

/**
 * Filter units per screen px. Browsers run an SVG filter at the resolution of its own user space,
 * so the clock's SVG works in a space this much finer than the screen and draws the wallpaper
 * scaled up into it; at 1 the glass edges would be visibly stepped on a high-density display.
 */
const RES = 3;
const W = 300 * RES;
const H = 650 * RES;
/** The filter only runs over the band the numerals are in, with room for their shadow. */
const BAND_MARGIN = 24;
const BAND_TOP = (CLOCK_TOP - BAND_MARGIN) * RES;
const BAND_HEIGHT = (CENTRE_H + STROKE + BAND_MARGIN * 2) * RES;

function shapeImage(layout: ClockLayout): string {
  return `data:image/svg+xml,${encodeURIComponent(clockShapeSvg(layout, RES))}`;
}


/** feColorMatrix rows that move an image's alpha into one colour channel of an opaque image. */
const ALPHA_TO_RED = "0 0 0 1 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0 1";
const ALPHA_TO_GREEN = "0 0 0 0 0  0 0 0 1 0  0 0 0 0 0  0 0 0 0 1";
const ALPHA_TO_BLUE = "0 0 0 0 0  0 0 0 0 0  0 0 0 1 0  0 0 0 0 1";
const ALPHA_TO_GREY = "0 0 0 1 0  0 0 0 1 0  0 0 0 1 0  0 0 0 0 1";
/** Red and green become the slope across and down: each minus the height in blue, around mid grey. */
const SLOPE_GAIN = 2;
const SLOPES = `${SLOPE_GAIN} 0 ${-SLOPE_GAIN} 0 0.5  0 ${SLOPE_GAIN} ${-SLOPE_GAIN} 0 0.5  0 0 0 0 0  0 0 0 0 1`;

/**
 * The numerals as liquid glass: flat slabs of frosted glass lying on the wallpaper, lit from the
 * top left. Steps, all in one SVG filter applied to a copy of the wallpaper:
 *
 * 1. Edge: the numerals' shape, slightly blurred, is a height that rises over a narrow rounded
 *    edge and is flat on top. Its slope (the height one px along, minus the height here) is a
 *    displacement map, so the wallpaper bends in the edge only, as through a lens' rim.
 * 2. Body: the wallpaper, frosted, bent, then lifted and warmed, cut to the numerals.
 * 3. Light: a soft glow along the middle of each stroke, shade just inside the edge, a highlight
 *    on the edges facing the light, a dark hairline around the outside and a faint shadow below.
 *
 * Works in every engine because it never reads the backdrop: the wallpaper is drawn again here.
 * Every length is in user units (offsets, blurs), never in filter pixels (a convolution or a
 * lighting filter), so it looks the same on any display density.
 * Decoration only: the time itself is the text inside the `<time>` around it.
 */
// Memoised: the Lock Screen re-renders on every move of a drag, and this is its costly part.
export const LockClock = memo(function LockClock({ text }: LockClockProps) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const layout = useMemo(() => (text === "" ? null : layoutOrNull(text)), [text]);
  const shape = useMemo(() => (layout ? shapeImage(layout) : null), [layout]);
  if (!shape) return null;
  const g = LOCK_GLASS;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="300" height="650" aria-hidden="true" focusable="false" style={{ position: "absolute", inset: 0, display: "block" }}>
      <defs>
        <filter id={`${id}-glass`} x="0" y={BAND_TOP} width={W} height={BAND_HEIGHT} filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
          <feImage href={shape} x="0" y="0" width={W} height={H} preserveAspectRatio="none" result="shape" />

          {/* 1. Edge */}
          <feGaussianBlur in="shape" stdDeviation={g.bevel * RES} result="height" />
          <feOffset in="height" dx={-RES} result="heightAcross" />
          <feOffset in="height" dy={-RES} result="heightDown" />
          <feColorMatrix in="heightAcross" type="matrix" values={ALPHA_TO_RED} result="red" />
          <feColorMatrix in="heightDown" type="matrix" values={ALPHA_TO_GREEN} result="green" />
          <feColorMatrix in="height" type="matrix" values={ALPHA_TO_BLUE} result="blue" />
          <feComposite in="red" in2="green" operator="arithmetic" k2="1" k3="1" result="redGreen" />
          <feComposite in="redGreen" in2="blue" operator="arithmetic" k2="1" k3="1" result="heights" />
          <feColorMatrix in="heights" type="matrix" values={SLOPES} result="map" />

          {/* 2. Body: the wallpaper, lightly frosted and bent, made brighter and richer, as polished glass. */}
          <feGaussianBlur in="SourceGraphic" stdDeviation={g.frost * RES} result="frosted" />
          <feDisplacementMap in="frosted" in2="map" scale={g.refraction * RES} xChannelSelector="R" yChannelSelector="G" result="bent" />
          <feColorMatrix in="bent" type="saturate" values={String(g.saturate)} result="rich" />
          <feComponentTransfer in="rich" result="lifted">
            <feFuncR type="gamma" amplitude={g.lift.amplitude} exponent={g.lift.exponent} offset={g.lift.offset} />
            <feFuncG type="gamma" amplitude={g.lift.amplitude} exponent={g.lift.exponent * 1.04} offset={g.lift.offset * 0.9} />
            <feFuncB type="gamma" amplitude={g.lift.amplitude} exponent={g.lift.exponent * 1.1} offset={g.lift.offset * 0.7} />
          </feComponentTransfer>

          {/* 3. Roundness: each stroke darker towards its sides and bright down its middle, like a rod. */}
          <feGaussianBlur in="shape" stdDeviation={g.rod.spread * RES} result="rodHeight" />
          <feColorMatrix in="rodHeight" type="matrix" values={ALPHA_TO_GREY} result="rodGrey" />
          <feComponentTransfer in="rodGrey" result="rodShade">
            <feFuncR type="table" tableValues={g.rod.profile} />
            <feFuncG type="table" tableValues={g.rod.profile} />
            <feFuncB type="table" tableValues={g.rod.profile} />
          </feComponentTransfer>
          {/* The glass carries light of its own: a pale base mixed in, so it stays light over dark wallpaper. */}
          <feFlood floodColor={g.base.color} result="baseColour" />
          <feComposite in="lifted" in2="baseColour" operator="arithmetic" k2={1 - g.base.amount} k3={g.base.amount} result="lit" />
          <feBlend in="lit" in2="rodShade" mode="multiply" result="shaded" />
          <feComposite in="shaded" in2="shape" operator="in" result="body" />

          {/* 4. Light: shade down the far side of each stroke, a bright streak down the lit side, a lit rim, a fine outline. */}
          <feMorphology in="shape" operator="erode" radius={g.streak.inset * RES} result="core" />
          <feOffset in="core" dx={-g.streak.offset * RES} dy={-g.streak.offset * 0.4 * RES} result="coreShifted" />
          <feGaussianBlur in="coreShifted" stdDeviation={g.streak.blur * RES} result="coreSoft" />
          <feFlood floodColor="#fffaf2" floodOpacity={g.streak.opacity} />
          <feComposite in2="coreSoft" operator="in" result="streakColour" />
          <feComposite in="streakColour" in2="shape" operator="in" result="streak" />

          <feOffset in="shape" dx={-g.shade.width * RES} dy={-g.shade.width * 0.3 * RES} result="towardLight" />
          <feComposite in="shape" in2="towardLight" operator="out" result="farSide" />
          <feGaussianBlur in="farSide" stdDeviation={g.shade.blur * RES} result="farSoft" />
          <feFlood floodColor={g.shade.color} floodOpacity={g.shade.opacity} />
          <feComposite in2="farSoft" operator="in" result="shadeColour" />
          <feComposite in="shadeColour" in2="shape" operator="in" result="shade" />

          <feOffset in="shape" dx={g.rim.offset * RES} dy={g.rim.offset * RES} result="shifted" />
          <feComposite in="shape" in2="shifted" operator="out" result="litEdge" />
          <feGaussianBlur in="litEdge" stdDeviation={g.rim.blur * RES} result="litSoft" />
          <feFlood floodColor="#fff6e8" floodOpacity={g.rim.opacity} />
          <feComposite in2="litSoft" operator="in" result="litColour" />
          <feComposite in="litColour" in2="shape" operator="in" result="rim" />

          <feMorphology in="shape" operator="erode" radius={g.edgeLine.width * RES} result="inset" />
          <feComposite in="shape" in2="inset" operator="out" result="edgeBand" />
          <feFlood floodColor="#fff" floodOpacity={g.edgeLine.opacity} />
          <feComposite in2="edgeBand" operator="in" result="edgeLine" />

          <feMorphology in="shape" operator="dilate" radius={g.outline.width * RES} result="grown" />
          <feFlood floodColor={g.outline.color} floodOpacity={g.outline.opacity} />
          <feComposite in2="grown" operator="in" result="outlineColour" />
          <feComposite in="outlineColour" in2="shape" operator="out" result="outline" />

          <feGaussianBlur in="shape" stdDeviation={g.shadow.blur * RES} result="shadowBlur" />
          <feOffset in="shadowBlur" dy={g.shadow.dy * RES} result="shadowOff" />
          <feFlood floodColor="#1e1208" floodOpacity={g.shadow.opacity} />
          <feComposite in2="shadowOff" operator="in" result="shadowColour" />
          <feComposite in="shadowColour" in2="shape" operator="out" result="shadow" />

          <feMerge>
            <feMergeNode in="shadow" />
            <feMergeNode in="outline" />
            <feMergeNode in="body" />
            <feMergeNode in="shade" />
            <feMergeNode in="streak" />
            <feMergeNode in="edgeLine" />
            <feMergeNode in="rim" />
          </feMerge>
        </filter>
        {/* The numerals as a mask, for the glints, which are drawn over the glass and not through it. */}
        <mask id={`${id}-inside`} maskUnits="userSpaceOnUse" x="0" y="0" width={W} height={H}>
          <image href={shape} x="0" y="0" width={W} height={H} preserveAspectRatio="none" />
        </mask>
        <filter id={`${id}-glow`} x="0" y={BAND_TOP} width={W} height={BAND_HEIGHT} filterUnits="userSpaceOnUse">
          <feGaussianBlur stdDeviation={g.glint.blur * RES} />
        </filter>
        <radialGradient id={`${id}-warmth`} cx={g.warmth.cx} cy={g.warmth.cy} r={g.warmth.r} gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor={g.warmth.color} stopOpacity={g.warmth.opacity} />
          <stop offset="1" stopColor={g.warmth.color} stopOpacity="0" />
        </radialGradient>
      </defs>
      <g filter={`url(#${id}-glass)`}>
        <g transform={`scale(${RES})`}>
          <WallpaperBackShapes prefix={`${id}-wall`} />
          <rect width="300" height="650" fill={`url(#${id}-warmth)`} />
        </g>
      </g>
      {/*
        Glints: where a lit fold of the wallpaper passes behind a numeral, the glass catches it as
        a bright band across the stroke, as on the owner's phone. The folds' own edges, drawn wide,
        blurred and kept inside the numerals.
      */}
      <g mask={`url(#${id}-inside)`}>
        <g filter={`url(#${id}-glow)`}>
          <g transform={`scale(${RES})`} fill="none" stroke="#fff" strokeLinecap="round">
            {BACK_LIT_EDGES.map((edge) => (
              <path key={edge.d} d={edge.d} strokeWidth={g.glint.width * edge.weight} strokeOpacity={g.glint.opacity * edge.weight} />
            ))}
          </g>
        </g>
      </g>
    </svg>
  );
});
