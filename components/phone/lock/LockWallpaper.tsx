/**
 * The Lock Screen wallpaper: draped satin sheets in brown, champagne, taupe and violet. The fold
 * lines and colours are traced from the owner's own Lock Screen screenshot (edge lines from an
 * edge map of it, colours sampled between the clock's digits), redrawn as vector shapes here.
 * It is two layers so the clock can sit between them: `back` is everything behind the digits,
 * `front` is the folds that run across their feet, as the iOS depth effect does.
 *
 * The Home Screen does not use this drawing: it is a plain dark grey (lib/phoneLayout.ts).
 */

import { memo } from "react";

interface LayerProps {
  className?: string;
}

/** A sheet's outline and the lit edge along it, in screen px (300 x 650). */
interface Sheet {
  key: string;
  /** The filled region. */
  area: string;
  /** The edge that catches the light: a thin bright line, with a soft glow just inside it. */
  edge: string;
  /** Where the glow inside the edge sits, relative to the edge (towards the sheet). */
  rim: { dx: number; dy: number; opacity: number };
  /** The shadow the sheet casts on what is under it, beyond its edge. */
  shadow: { dx: number; dy: number; opacity: number };
  edgeOpacity: number;
}

/* ---- Edges, traced from the owner's screenshot ---- */

/** The curl of the upper-left sheet: in from the top, bulging right, sweeping down to the left edge. */
const CURL_EDGE = "M 113 -5 C 150 0 162 45 155 82 C 148 115 110 142 72 175 C 42 203 14 245 -5 292";
/** Upper edge of the big light sheet: down from the top, across behind the clock. */
const SHEET_TOP = "M 218 -5 C 210 60 190 118 152 162 C 118 198 70 222 20 262";
/** Lower edge of the big light sheet: in from the right, across to the left edge. */
const SHEET_BOTTOM = "M 305 102 C 282 158 222 195 160 215 C 100 234 40 256 -5 300";
/** The small curl on the right, behind the last digit. */
const RIGHT_CURL_EDGE = "M 305 198 C 282 214 258 248 248 300 L 246 340";
/** The front fold that covers the digits' feet. */
const FRONT_EDGE = "M -5 304 C 10 292 30 285 60 286 C 100 288 140 302 175 312 C 210 322 245 324 270 319 C 285 316 296 311 305 306";
/** The violet sheet's edge, rising from the bottom left to the right. */
const VIOLET_EDGE = "M -5 535 C 12 484 50 442 100 418 C 160 393 220 385 255 356 C 276 337 292 318 305 300";
/** The silver sheet's edge, rising from the bottom to the right. */
const SILVER_EDGE = "M 145 660 C 142 592 165 525 213 467 C 255 418 286 370 305 326";

const BACK_SHEETS: readonly Sheet[] = [
  {
    key: "curl",
    area: `M -5 -5 L 113 -5 C 150 0 162 45 155 82 C 148 115 110 142 72 175 C 42 203 14 245 -5 292 Z`,
    edge: CURL_EDGE,
    rim: { dx: -5, dy: -3, opacity: 0.28 },
    shadow: { dx: 5, dy: 4, opacity: 0.42 },
    edgeOpacity: 0.75,
  },
  {
    key: "sheet",
    area: `M 218 -5 C 210 60 190 118 152 162 C 118 198 70 222 20 262 L -5 300 C 40 256 100 234 160 215 C 222 195 282 158 305 102 L 305 -5 Z`,
    edge: SHEET_BOTTOM,
    rim: { dx: 0, dy: -6, opacity: 0.3 },
    shadow: { dx: 0, dy: 5, opacity: 0.45 },
    edgeOpacity: 0.85,
  },
  {
    key: "rightCurl",
    area: `M 305 198 C 282 214 258 248 248 300 L 246 340 L 305 340 Z`,
    edge: RIGHT_CURL_EDGE,
    rim: { dx: 5, dy: 0, opacity: 0.25 },
    shadow: { dx: -5, dy: 0, opacity: 0.4 },
    edgeOpacity: 0.7,
  },
];

const FRONT_SHEETS: readonly Sheet[] = [
  {
    key: "f1",
    area: `${FRONT_EDGE} L 305 655 L -5 655 Z`,
    edge: FRONT_EDGE,
    rim: { dx: 0, dy: 7, opacity: 0.26 },
    shadow: { dx: 0, dy: -5, opacity: 0.45 },
    edgeOpacity: 0.85,
  },
  {
    key: "f2",
    area: `${VIOLET_EDGE} L 305 655 L -5 655 Z`,
    edge: VIOLET_EDGE,
    rim: { dx: 0, dy: 7, opacity: 0.18 },
    shadow: { dx: 0, dy: -4, opacity: 0.4 },
    edgeOpacity: 0.8,
  },
  {
    key: "f3",
    area: `${SILVER_EDGE} L 305 660 Z`,
    edge: SILVER_EDGE,
    rim: { dx: 7, dy: 3, opacity: 0.3 },
    shadow: { dx: -5, dy: 0, opacity: 0.4 },
    edgeOpacity: 0.85,
  },
];

function SheetShapes({ sheet, fill, prefix }: { sheet: Sheet; fill: string; prefix: string }) {
  const soft = `url(#${prefix}-soft)`;
  return (
    <>
      <path d={sheet.area} fill="#000" opacity={sheet.shadow.opacity} filter={soft} transform={`translate(${sheet.shadow.dx} ${sheet.shadow.dy})`} />
      <path d={sheet.area} fill={fill} />
      <path d={sheet.edge} fill="none" stroke="#fff" strokeOpacity={sheet.rim.opacity} strokeWidth="10" filter={soft} transform={`translate(${sheet.rim.dx} ${sheet.rim.dy})`} />
      <path d={sheet.edge} fill="none" stroke="#fff" strokeOpacity={sheet.edgeOpacity} strokeWidth="0.9" />
    </>
  );
}

function SoftFilter({ id }: { id: string }) {
  return (
    <filter id={id} x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="5" />
    </filter>
  );
}

/**
 * The shapes of the back layer, with their gradients and filters under `prefix`, so the clock can
 * draw the same wallpaper again inside its own SVG (as the picture its glass bends).
 */
export function WallpaperBackShapes({ prefix }: { prefix: string }) {
  const url = (name: string) => `url(#${prefix}-${name})`;
  const fills: Record<string, string> = { curl: url("curl"), sheet: url("sheet"), rightCurl: url("rightCurl") };
  return (
    <>
      <defs>
        {/* Dark brown behind the sheets, measured between the digits, turning violet below. */}
        <linearGradient id={`${prefix}-base`} x1="0" y1="0" x2="0.3" y2="1">
          <stop offset="0" stopColor="#4e392d" />
          <stop offset="0.45" stopColor="#56402f" />
          <stop offset="0.7" stopColor="#3b3240" />
          <stop offset="1" stopColor="#241f2c" />
        </linearGradient>
        <linearGradient id={`${prefix}-curl`} gradientUnits="userSpaceOnUse" x1="0" y1="60" x2="150" y2="110">
          <stop offset="0" stopColor="#654a36" />
          <stop offset="0.5" stopColor="#7c5f48" />
          <stop offset="0.85" stopColor="#b4a295" />
          <stop offset="1" stopColor="#cbbfb3" />
        </linearGradient>
        <radialGradient id={`${prefix}-gold`} cx="0" cy="165" r="105" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#c8934f" stopOpacity="0.95" />
          <stop offset="1" stopColor="#c8934f" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${prefix}-sheet`} gradientUnits="userSpaceOnUse" x1="170" y1="70" x2="250" y2="190">
          <stop offset="0" stopColor="#6e5545" />
          <stop offset="0.45" stopColor="#a89584" />
          <stop offset="1" stopColor="#d6ccc3" />
        </linearGradient>
        <linearGradient id={`${prefix}-rightCurl`} gradientUnits="userSpaceOnUse" x1="250" y1="0" x2="305" y2="0">
          <stop offset="0" stopColor="#9e9188" />
          <stop offset="1" stopColor="#dcd6d0" />
        </linearGradient>
        <SoftFilter id={`${prefix}-soft`} />
      </defs>

      <rect width="300" height="650" fill={url("base")} />
      {BACK_SHEETS.map((sheet) => (
        <SheetShapes key={sheet.key} sheet={sheet} fill={fills[sheet.key]} prefix={prefix} />
      ))}
      <rect width="300" height="650" fill={url("gold")} />
      {/* The big sheet's upper edge is in shadow, not lit: a soft darker line only. */}
      <path d={SHEET_TOP} fill="none" stroke="#2e2119" strokeOpacity="0.35" strokeWidth="6" filter={url("soft")} />
    </>
  );
}

// Both layers are memoised: the Lock Screen re-renders on every move of a drag.
export const WallpaperBack = memo(function WallpaperBack({ className }: LayerProps) {
  return (
    <svg viewBox="0 0 300 650" width="300" height="650" aria-hidden="true" focusable="false" className={className}>
      <WallpaperBackShapes prefix="lockwall-back" />
    </svg>
  );
});

export const WallpaperFront = memo(function WallpaperFront({ className }: LayerProps) {
  const prefix = "lockwall-front";
  const url = (name: string) => `url(#${prefix}-${name})`;
  const fills: Record<string, string> = { f1: url("f1"), f2: url("f2"), f3: url("f3") };
  return (
    <svg viewBox="0 0 300 650" width="300" height="650" aria-hidden="true" focusable="false" className={className}>
      <defs>
        <linearGradient id={`${prefix}-f1`} gradientUnits="userSpaceOnUse" x1="150" y1="300" x2="30" y2="440">
          <stop offset="0" stopColor="#b09484" />
          <stop offset="0.6" stopColor="#84685d" />
          <stop offset="1" stopColor="#564440" />
        </linearGradient>
        <linearGradient id={`${prefix}-f2`} gradientUnits="userSpaceOnUse" x1="230" y1="400" x2="40" y2="560">
          <stop offset="0" stopColor="#8d837c" />
          <stop offset="0.45" stopColor="#4a4150" />
          <stop offset="1" stopColor="#1b1722" />
        </linearGradient>
        <radialGradient id={`${prefix}-blue`} cx="140" cy="600" r="95" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#4b4f78" stopOpacity="0.85" />
          <stop offset="1" stopColor="#4b4f78" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${prefix}-f3`} gradientUnits="userSpaceOnUse" x1="200" y1="560" x2="300" y2="430">
          <stop offset="0" stopColor="#6c6d7b" />
          <stop offset="0.6" stopColor="#a7a19e" />
          <stop offset="1" stopColor="#cfc9c3" />
        </linearGradient>
        <SoftFilter id={`${prefix}-soft`} />
      </defs>

      {FRONT_SHEETS.map((sheet) => (
        <g key={sheet.key}>
          <SheetShapes sheet={sheet} fill={fills[sheet.key]} prefix={prefix} />
          {sheet.key === "f2" ? <path d={sheet.area} fill={url("blue")} /> : null}
        </g>
      ))}
    </svg>
  );
});

/** The lit fold edges of the back layer, for the clock's glints (components/phone/lock/LockClock.tsx). */
export const BACK_LIT_EDGES: ReadonlyArray<{ d: string; weight: number }> = [
  { d: CURL_EDGE, weight: 1 },
  { d: SHEET_BOTTOM, weight: 1 },
  { d: RIGHT_CURL_EDGE, weight: 0.7 },
  { d: FRONT_EDGE, weight: 0.8 },
];
