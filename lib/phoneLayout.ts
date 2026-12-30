import type { GithubCell, GithubCellLevel, GridSlot, Rect, TapTarget } from "@/types/phone";

/**
 * Layout constants for the /phone route, in CSS px.
 * Source: measured design spec. Screen-relative unless noted.
 */

export const PAGE_BG = "#111111";
/**
 * The Home Screen wallpaper: a plain dark grey, a shade lighter at the top, so the phone reads as one tone with
 * its darker bezel (.frame in components/phone/phone.module.css). `WALLPAPER` is its
 * middle tone, for anything that needs one flat colour.
 */
export const WALLPAPER = "#2b2b2d";
export const HOME_WALLPAPER_GRADIENT = "linear-gradient(172deg, #313133 0%, #2b2b2d 50%, #252527 100%)";


export const FRAME = { width: 312, height: 662, radius: 46, padding: 6 } as const;
export const SCREEN = { width: 300, height: 650, radius: 40 } as const;

/**
 * The screen's background: the gradient at exactly the screen's size from its top-left corner (so
 * a crop of it lines up with the screen at any point), over its middle tone.
 */
export const HOME_WALLPAPER_BACKGROUND = `${HOME_WALLPAPER_GRADIENT} 0 0 / ${SCREEN.width}px ${SCREEN.height}px no-repeat ${WALLPAPER}`;
/** Corner smoothing of the phone body and screen outlines (squircle corners). */
export const CORNER_SMOOTHING = 0.6;
/** Width of the lit outline ring around the phone body. */
export const FRAME_RIM_WIDTH = 3;
export const FRAME_FONT_STACK =
  '-apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, system-ui, sans-serif';

/**
 * Font stack of the Discord screen. "gg sans" is Discord's proprietary face and is not bundled,
 * so it only applies if installed; Noto Sans is Discord's own declared fallback, loaded through
 * `--font-discord-fallback` (components/phone/discord/discordFont.ts).
 */
export const DISCORD_FONT_STACK =
  '"gg sans", var(--font-discord-fallback), "Noto Sans", "Helvetica Neue", Helvetica, Arial, sans-serif';

/**
 * Font stack of the Monkeytype screen: Roboto Mono, loaded through `--font-roboto-mono`
 * (components/phone/monkeytype/monkeytypeFont.ts), then the system monospace faces.
 */
export const MONKEYTYPE_FONT_STACK = "var(--font-roboto-mono), ui-monospace, Menlo, monospace";

/** Layer of the island and status bar: above the Social folder overlay. */
export const STATUS_Z_INDEX = 30;

export const ISLAND: Rect = { x: 106, y: 10.5, width: 88, height: 26 };

/** Approximate SF-style vertical metrics, used to place text by baseline. */
export const FONT_METRICS = { ascent: 0.95, descent: 0.24 } as const;

/** Top of a line box so that the text baseline lands on `baseline`. */
export function topForBaseline(
  baseline: number,
  fontSize: number,
  lineHeight: number,
): number {
  const content = (FONT_METRICS.ascent + FONT_METRICS.descent) * fontSize;
  return baseline - (lineHeight - content) / 2 - FONT_METRICS.ascent * fontSize;
}

/** Raised when a layout helper is given a slot, index or count outside its range. */
export class PhoneLayoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PhoneLayoutError";
  }
}

function assertIndex(name: string, value: number, count: number): void {
  if (!Number.isInteger(value) || value < 0 || value >= count) {
    throw new PhoneLayoutError(`${name} ${value} is outside 0..${count - 1}`);
  }
}

// ---- Status bar ----
export const STATUS = {
  time: { x: 33.6, baseline: 27, fontSize: 13, weight: 600, letterSpacing: -0.6 },
  /** Widest the time text may grow (5 characters need about 32); keeps the moon clear of the island. */
  timeMaxWidth: 48,
  /** Gap between the time and the moon. */
  moonGap: 6,
  /** The moon sits in the time's flex row; its bottom edge is `baselineDrop` below the text baseline. */
  moon: { size: 10.2, baselineDrop: 0.6 },
  /** Server-rendered stand-in for the time: invisible, only reserves a 4-character width. */
  timePlaceholder: "9:41",
  signalBars: [
    { x: 215.1, height: 3.6 },
    { x: 219.3, height: 5.4 },
    { x: 223.2, height: 7.5 },
    { x: 227.4, height: 9.6 },
  ],
  signalBarWidth: 2.7,
  signalBottom: 27,
  fiveG: { x: 235.5, baseline: 26.6, fontSize: 11, weight: 500, letterSpacing: -0.5 },
  battery: { body: { x: 254.4, y: 17.1, width: 18.9, height: 10.2 } as Rect, bodyRadius: 3.5, nub: { x: 274.2, y: 21, width: 0.9, height: 2.4 } as Rect },
  batteryText: { x: 256, baseline: 25.5, fontSize: 9, weight: 700, letterSpacing: -0.5 },
  batteryGreen: "#00ca48",
  batteryGreenP3: "color(display-p3 0.004 0.788 0.278)",
} as const;

// ---- Grid ----
/**
 * The Home Screen grid. Cells are 69.5 x 75; a widget spans 2 x 2 (square) or
 * 4 x 2 (wide) cells.
 */
export const GRID = {
  x: 11,
  y: 51,
  columns: 4,
  rows: 6,
  cell: { width: 69.5, height: 75 },
} as const;

// ---- Widgets ----
export const WIDGET_SIZE = { width: 124.2, height: 124.4, radius: 22 } as const;
/** Gap between two square widgets side by side in the original design. */
export const WIDGET_GAP = 14.7;
/** A wide widget is two square ones plus the gap between them. */
export const WIDE_WIDGET_WIDTH = 2 * WIDGET_SIZE.width + WIDGET_GAP;
/** Offset of a widget inside its block of grid cells. */
export const WIDGET_INSET = { x: 7.45, y: 9.7 } as const;
/** Widget label baseline, below the widget top. */
export const WIDGET_LABEL_OFFSET = 137.1;

export const SPOTIFY_GRADIENT = "linear-gradient(180deg, #aa2e00, #942700)";
export const SPOTIFY_BG_MID = "#992a00";

// GitHub grid. Positions are relative to the widget's top-left.
const GITHUB_CELL = 11.8;
const GITHUB_PITCH = 14.7;
const GITHUB_COLUMNS = 17;
const GITHUB_ROWS = 7;
const GITHUB_GRID_WIDTH = (GITHUB_COLUMNS - 1) * GITHUB_PITCH + GITHUB_CELL;
const GITHUB_GRID_HEIGHT = (GITHUB_ROWS - 1) * GITHUB_PITCH + GITHUB_CELL;

export const GITHUB_GRID = {
  columns: GITHUB_COLUMNS,
  rows: GITHUB_ROWS,
  originX: (WIDE_WIDGET_WIDTH - GITHUB_GRID_WIDTH) / 2,
  originY: (WIDGET_SIZE.height - GITHUB_GRID_HEIGHT) / 2,
  cell: GITHUB_CELL,
  pitch: GITHUB_PITCH,
  radius: 2,
  bigRadius: 9,
  /** Lightness steps of one green hue, darker is more activity; the top level is the only one past 3:1 on white. */
  colors: {
    none: "#edeff2",
    low: "#b4efc0",
    medium: "#6fe08a",
    high: "#22c545",
    highest: "#00a812",
  } as Record<GithubCellLevel, string>,
  /** The tile behind the cells. */
  background: "#ffffff",
} as const;

export const GITHUB_SLOT_ID = "github";

/** Which of the grid's three large corners (if any) a 1-based cell sits on. */
export function githubBigCorner(row: number, col: number): GithubCell["bigCorner"] {
  if (row === 1 && col === 1) return "top-left";
  if (row === 1 && col === GITHUB_GRID.columns) return "top-right";
  if (row === GITHUB_GRID.rows && col === 1) return "bottom-left";
  return undefined;
}

/** A cell at a 1-based position; the large corner is added only where one belongs. */
export function githubCell(row: number, col: number, level: GithubCellLevel): GithubCell {
  const bigCorner = githubBigCorner(row, col);
  return bigCorner ? { row, col, level, bigCorner } : { row, col, level };
}

/** All 119 cells with no activity: what the widget shows when there is no data. Row-major. */
export function buildPlaceholderGithubCells(): GithubCell[] {
  const cells: GithubCell[] = [];
  for (let row = 1; row <= GITHUB_GRID.rows; row++) {
    for (let col = 1; col <= GITHUB_GRID.columns; col++) cells.push(githubCell(row, col, "none"));
  }
  return cells;
}

/** Widget-relative position of a 1-based grid cell. Throws outside 1..7 x 1..17. */
export function githubCellPosition(row: number, col: number): Rect {
  assertIndex("GitHub row", row - 1, GITHUB_GRID.rows);
  assertIndex("GitHub column", col - 1, GITHUB_GRID.columns);
  return {
    x: GITHUB_GRID.originX + GITHUB_GRID.pitch * (col - 1),
    y: GITHUB_GRID.originY + GITHUB_GRID.pitch * (row - 1),
    width: GITHUB_GRID.cell,
    height: GITHUB_GRID.cell,
  };
}

/** CSS border-radius string for a cell, honouring the one large corner. */
export function githubCellRadius(bigCorner: GithubCell["bigCorner"]): string {
  const s = `${GITHUB_GRID.radius}px`;
  const b = `${GITHUB_GRID.bigRadius}px`;
  // order: top-left top-right bottom-right bottom-left
  if (bigCorner === "top-left") return `${b} ${s} ${s} ${s}`;
  if (bigCorner === "top-right") return `${s} ${b} ${s} ${s}`;
  if (bigCorner === "bottom-left") return `${s} ${s} ${s} ${b}`;
  return s;
}

// ---- Spotify internals (relative to the widget's top-left) ----
export const SPOTIFY = {
  art: { x: 12.15, y: 12.45, width: 54, height: 54, radius: 5 } as Rect & { radius: number },
  artColor: "#c9561f",
  logo: { x: 96.15, y: 13.35, size: 15.3 },
  textX: 12.15,
  fontSize: 10.5,
  letterSpacing: -0.55,
  lineHeight: 13.65,
  /** First title line; the artist follows one line after the last title line. */
  titleBaseline: 81.7,
  textWidth: 62,
  /** The title is clamped to this many lines; the artist always gets one. */
  maxTitleLines: 2,
  play: { x: 81.75, y: 76.6, size: 30 },
  triangle: { width: 10.5, height: 12, offsetX: 1.05 },
  /** Pause glyph (viewBox 0 0 `play.size`): two bars at `xs`. */
  pause: { barWidth: 3.2, barHeight: 11, xs: [10.2, 16.6], y: 9.5, radius: 1 },
  /** Fade between tracks and for the art load. */
  fadeMs: 160,
} as const;

export const SPOTIFY_SLOT_ID = "spotify";

// ---- Weather internals (relative to the widget's top-left) ----
const WEATHER_PADDING_X = 14;
const WEATHER_STRIP_RIGHT = WIDE_WIDGET_WIDTH - WEATHER_PADDING_X;

export const WEATHER = {
  gradient: "linear-gradient(180deg, #2a66b8 0%, #1d4f9a 100%)",
  /** Shown when the current conditions are at night; fades in over the day gradient. */
  nightGradient: "linear-gradient(180deg, #24407a 0%, #162a57 100%)",
  /** Placeholder to live (and day to night) cross-fade, matching the Spotify widget. */
  fadeMs: 160,
  textColor: "#fff",
  softColor: "#EAF1FB",
  /** Glyph colours; `separator` outlines a cloud where it overlaps another shape. */
  glyphColors: {
    sun: "#FFD60A",
    moon: "#F5E9B8",
    cloud: "#fff",
    lightCloud: "#E3EAF4",
    stormCloud: "#C9D3E3",
    rain: "#7FD1FF",
    fog: "#EAF1FB",
    separator: "#24589F",
  },
  /** The placeholder's stand-in for a glyph: a short rounded bar centred in the glyph box. */
  placeholderBar: { width: 8, height: 1.5, color: "rgba(255,255,255,.35)" },
  paddingX: WEATHER_PADDING_X,
  /** Distance from the widget's right edge to the right-aligned block. */
  rightInset: WIDE_WIDGET_WIDTH - WEATHER_STRIP_RIGHT,
  arrow: { x: 14, y: 15, size: 8 },
  /** `maxWidth` ends 58 short of the corner glyph; a longer name is cut with an ellipsis. */
  city: { x: 25, top: 12, fontSize: 11, lineHeight: 13, weight: 600, letterSpacing: -0.1, maxWidth: 150 },
  /** `maxWidth` fits "-104" at 34px (about 76) and keeps 47 clear of the right block. */
  temperature: { x: 14, top: 25, fontSize: 34, lineHeight: 38, weight: 300, letterSpacing: -1, maxWidth: 84 },
  /** Widest the condition and high/low lines (and the corner glyph) may grow, measured from the right inset. */
  rightBlockMaxWidth: 104,
  conditionGlyph: { top: 14, size: 16 },
  condition: { top: 34, fontSize: 10, lineHeight: 12, weight: 500 },
  range: { top: 47, fontSize: 10, lineHeight: 12, weight: 500 },
  strip: {
    x: WEATHER_PADDING_X,
    y: 72,
    width: WEATHER_STRIP_RIGHT - WEATHER_PADDING_X,
    height: 42,
    columns: 6,
  },
  // Offsets inside one hourly column.
  hour: {
    timeTop: 0,
    timeFontSize: 9,
    timeLineHeight: 11,
    glyphTop: 13,
    glyphSize: 15,
    temperatureTop: 30,
    temperatureFontSize: 10.5,
    temperatureLineHeight: 12,
    temperatureLetterSpacing: -0.2,
  },
  dots: {
    x: 255.1,
    size: 5,
    tops: [54.7, 64.7],
    active: "#fff",
    inactive: "rgba(255,255,255,0.6)",
  },
  /** "Weather data by Open-Meteo", centred under the phone frame (outside the screen). */
  attribution: { marginTop: 12, fontSize: 12, lineHeight: 16, weight: 400, paddingY: 4, color: "#c4bdb5" },
} as const;

/**
 * The text blocks of the widget at their widest, widget-relative: the boxes the
 * text may occupy, whatever the data. The glyph box is the corner glyph.
 */
export function weatherTextBlocks(): Record<"city" | "temperature" | "glyph" | "condition" | "range", Rect> {
  const { city, temperature, conditionGlyph, condition, range, rightBlockMaxWidth, rightInset } = WEATHER;
  const rightEdge = WIDE_WIDGET_WIDTH - rightInset;
  const rightBlock = (top: number, height: number, width: number): Rect => ({
    x: rightEdge - width,
    y: top,
    width,
    height,
  });
  return {
    city: { x: city.x, y: city.top, width: city.maxWidth, height: city.lineHeight },
    temperature: { x: temperature.x, y: temperature.top, width: temperature.maxWidth, height: temperature.lineHeight },
    glyph: rightBlock(conditionGlyph.top, conditionGlyph.size, conditionGlyph.size),
    condition: rightBlock(condition.top, condition.lineHeight, rightBlockMaxWidth),
    range: rightBlock(range.top, range.lineHeight, rightBlockMaxWidth),
  };
}

// ---- App & folder cells ----
/** Left edge of each app icon, by grid column. */
export const COLUMN_X = [21.6, 90.8, 160.6, 229.8] as const;
/** Offset of an app icon below the top of its cell. */
export const APP_ICON_INSET_Y = 10.57;
export const APP_ICON = { size: 48.8, radius: 12.8 } as const;
export const LABEL = { fontSize: 9.15, weight: 500, lineHeight: 11, baselineOffset: 61.2 } as const;
export const FOLDER = { radius: 13 } as const;

export const MINI_ICON = {
  size: 10.4,
  radius: 2.7,
  colOffsets: [6.9, 19.3, 31.7],
  rowOffsets: [7.5, 19.8, 32],
} as const;

/** Mini icons per row inside a folder tile. */
const MINI_ICON_COLUMNS = 3;
const MINI_ICON_CAPACITY = 9;

/** Position of a mini icon inside its folder tile (tile-relative). Throws outside 0..8. */
export function folderMiniIconPosition(index: number): Rect {
  assertIndex("Mini icon", index, MINI_ICON_CAPACITY);
  const col = index % MINI_ICON_COLUMNS;
  const row = Math.floor(index / MINI_ICON_COLUMNS);
  return {
    x: MINI_ICON.colOffsets[col] ?? 0,
    y: MINI_ICON.rowOffsets[row] ?? 0,
    width: MINI_ICON.size,
    height: MINI_ICON.size,
  };
}

function assertSlot(slot: GridSlot): void {
  const { col, row, colSpan, rowSpan } = slot;
  const whole = [col, row, colSpan, rowSpan].every(Number.isInteger);
  const fits =
    col >= 0 && row >= 0 && colSpan >= 1 && rowSpan >= 1 &&
    col + colSpan <= GRID.columns && row + rowSpan <= GRID.rows;
  if (!whole || !fits) throw new PhoneLayoutError(`Slot "${slot.id}" does not fit the grid`);
}

/** The slot's whole block of grid cells: the hover and hit area. */
export function slotRect(slot: GridSlot): Rect {
  assertSlot(slot);
  return {
    x: GRID.x + slot.col * GRID.cell.width,
    y: GRID.y + slot.row * GRID.cell.height,
    width: slot.colSpan * GRID.cell.width,
    height: slot.rowSpan * GRID.cell.height,
  };
}

/** What is drawn for the slot: the widget, app icon or folder tile inside its block. */
export function slotContentRect(slot: GridSlot): Rect {
  const block = slotRect(slot);
  if (slot.kind === "wideWidget" || slot.kind === "squareWidget") {
    const width = slot.kind === "wideWidget" ? WIDE_WIDGET_WIDTH : WIDGET_SIZE.width;
    return { x: block.x + WIDGET_INSET.x, y: block.y + WIDGET_INSET.y, width, height: WIDGET_SIZE.height };
  }
  const x = COLUMN_X[slot.col];
  if (x === undefined) throw new PhoneLayoutError(`Slot "${slot.id}" has no icon column`);
  return { x, y: block.y + APP_ICON_INSET_Y, width: APP_ICON.size, height: APP_ICON.size };
}

/** Screen-relative baseline of the label under a slot's content. */
export function slotLabelBaseline(slot: GridSlot): number {
  const content = slotContentRect(slot);
  const offset = slot.kind === "wideWidget" || slot.kind === "squareWidget" ? WIDGET_LABEL_OFFSET : LABEL.baselineOffset;
  return content.y + offset;
}

export function rectCenter(rect: Rect): { x: number; y: number } {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

export const SOCIAL_SLOT_ID = "folder-social";
export const NOTES_SLOT_ID = "notes";
export const MYBJJ_SLOT_ID = "mybjj";
export const MONKEYTYPE_SLOT_ID = "monkeytype";

/** Everything on the Home Screen grid. */
export const HOME_SLOTS: readonly GridSlot[] = [
  { id: "weather", kind: "wideWidget", col: 0, row: 0, colSpan: 4, rowSpan: 2 },
  { id: SPOTIFY_SLOT_ID, kind: "squareWidget", col: 0, row: 2, colSpan: 2, rowSpan: 2 },
  { id: SOCIAL_SLOT_ID, kind: "folder", col: 2, row: 2, colSpan: 1, rowSpan: 1 },
  { id: NOTES_SLOT_ID, kind: "app", col: 3, row: 2, colSpan: 1, rowSpan: 1 },
  { id: MYBJJ_SLOT_ID, kind: "app", col: 2, row: 3, colSpan: 1, rowSpan: 1 },
  { id: MONKEYTYPE_SLOT_ID, kind: "app", col: 3, row: 3, colSpan: 1, rowSpan: 1 },
  { id: GITHUB_SLOT_ID, kind: "wideWidget", col: 0, row: 4, colSpan: 4, rowSpan: 2 },
];

export function getSlot(id: string): GridSlot {
  const slot = HOME_SLOTS.find((s) => s.id === id);
  if (!slot) throw new PhoneLayoutError(`Unknown slot "${id}"`);
  return slot;
}

// ---- Open Social folder (screen-relative unless noted) ----
export const FOLDER_OVERLAY = {
  backdropColor: "rgba(20, 17, 13, 0.5)",
  backdropBlur: 20,
  panelBlur: 30,
  panel: { x: 24, y: 200, width: 252, radius: 38, paddingTop: 20, paddingBottom: 5, rowPitch: 75 },
  columns: 3,
  iconCentersX: [79.3, 150, 220.7],
  /** Top of the first row of icons. */
  iconTop: 220,
  labelWidth: 66,
  /** Room below the label baseline inside an item box. */
  labelDescent: 3,
  title: { baseline: 182, fontSize: 17, lineHeight: 20, weight: 600, letterSpacing: -0.2 },
  motion: { openMs: 320, closeMs: 240, reducedMs: 120, titleDelayMs: 80, titleMs: 200, startScale: 0.2 },
  openEasing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
  closeEasing: "cubic-bezier(0.4, 0, 0.2, 1)",
  overlayZIndex: 20,
} as const;

/** The shell and motion shared by the in-phone app screens, which grow from their icon. */
const APP_SCREEN_BASE = {
  /** Above the tap targets and folder overlay; inside the folder dialog for folder apps, at screen level for Notes. */
  zIndex: 25,
  statusClearance: 34,
  navHeight: 44,
  padX: 12,
  motion: { openMs: 320, closeMs: 240, reducedMs: 120, fadeInMs: 140, fadeOutMs: 100, fadeOutDelayMs: 140 },
  startScale: APP_ICON.size / SCREEN.width,
  startRadius: APP_ICON.radius / (APP_ICON.size / SCREEN.width),
  endRadius: SCREEN.radius,
} as const;

/** Constants of the in-phone LinkedIn screen. */
export const LINKEDIN_SCREEN = {
  ...APP_SCREEN_BASE,
  collapsed: { experience: 5, education: 2, licenses: 2, skills: 3 },
} as const;

/** Constants of the in-phone Discord screen. It shares the LinkedIn screen's shell and motion. */
export const DISCORD_SCREEN = APP_SCREEN_BASE;

/** Constants of the in-phone Instagram screen. It shares the same shell and motion. */
export const INSTAGRAM_SCREEN = APP_SCREEN_BASE;

/** Constants of the in-phone Notes screen: the shared shell plus the list/detail push and pop. */
export const NOTES_SCREEN = {
  ...APP_SCREEN_BASE,
  motion: { ...APP_SCREEN_BASE.motion, pushMs: 300, popMs: 260 },
} as const;

/** Constants of the in-phone myBJJ screen. It shares the same shell and motion. */
export const MYBJJ_SCREEN = APP_SCREEN_BASE;

/** Constants of the in-phone Monkeytype screen. It shares the same shell and motion. */
export const MONKEYTYPE_SCREEN = APP_SCREEN_BASE;

/** Constants of the in-phone Claude chat screen. It shares the same shell and motion. */
export const CLAUDE_SCREEN = APP_SCREEN_BASE;

/**
 * Constants of the in-phone Safari (guestbook) screen: the shared shell plus the Safari bar and the
 * sign sheet. The sheet's rows add up to 597px (8 top padding, 44 title row, 207 drawing pad, 8 + 44 + 4 + 44 tool
 * rows, 12 + 68 note field, 12 + 44 name field, 12 + 18 message, 44 Post, 28 bottom padding), so it is 600px on the
 * 4px grid, which leaves 50px of the 650px screen above it (at least 48 are kept clear).
 */
export const SAFARI_SCREEN = {
  ...APP_SCREEN_BASE,
  barHeight: 48,
  barBottomPad: 24,
  sheetHeight: 600,
} as const;

/**
 * Constants of the in-phone Maps screen: the shared shell plus its own vertical layout.
 * The map is the top `mapHeight` px and the sheet the bottom `sheetHeight` px, side by side, so no
 * sheet, shadow or fade of ours can ever cover Google's logo and terms strip at the map's foot
 * (the bottom `attributionBand` px of the map). Our pill and chips all end above that band.
 */
export const MAPS_SCREEN = {
  ...APP_SCREEN_BASE,
  mapHeight: 374,
  sheetHeight: 276,
  /** The sheet's heading and count sit above the scrolling list. */
  sheetHeaderHeight: 40,
  /** Bottom of the sheet's list kept clear for the home indicator. */
  sheetBottomPad: 28,
  /** One row: the back button, then the four chips. */
  barTop: 44,
  barHeight: 32,
  chipsTop: 44,
  chipHeight: 32,
  /** Keep-clear zone at the bottom of the map for Google's logo and terms strip. */
  attributionBand: 40,
  /** Distance from the map's centre to the middle of the band the back button and chips leave free. */
  selectionOffset: 20,
  fitPadding: { top: 126, right: 56, bottom: 48, left: 32 },
  /** The sketch map's plot box, in px from the map's edges. The top is where a pin TIP may sit, so the 34px pin, 46px when selected, stays below the chips. */
  sketchPadding: { top: 124, right: 32, bottom: 56, left: 32 },
} as const;

/** Maps text: Roboto (see components/phone/maps/mapsFont.ts), the face Google's own attribution uses. */
export const MAPS_FONT_STACK =
  'var(--font-maps), Roboto, "Google Sans", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif';

/**
 * Switches for the live pieces of the Discord screen, in one place.
 * `customStatus: false` removes the status bubble; `activity: false` removes the activity card.
 * Neither piece is then even held in memory. The activity card only ever shows the game's
 * name and elapsed time, never its details or state text, which can leak file or project names.
 */
export const DISCORD_FEATURES = { customStatus: true, activity: true } as const;

/** Centre of folder item `index`'s icon in screen coordinates: where the LinkedIn screen grows from. */
export function folderIconCenter(index: number): { x: number; y: number } {
  if (!Number.isInteger(index) || index < 0) {
    throw new PhoneLayoutError(`Folder item index ${index} must be a whole number from 0`);
  }
  const { panel, columns, iconCentersX, iconTop } = FOLDER_OVERLAY;
  const x = iconCentersX[index % columns];
  if (x === undefined) throw new PhoneLayoutError(`Folder column ${index % columns} is not defined`);
  return { x, y: iconTop + panel.rowPitch * Math.floor(index / columns) + APP_ICON.size / 2 };
}

/** Centre of a Home Screen slot's icon in screen coordinates: where a screen opened from that icon grows from. */
export function slotOrigin(id: string): { x: number; y: number } {
  return rectCenter(slotContentRect(getSlot(id)));
}

/** The glass panel for a folder with `itemCount` items (3 per row). Throws below 1. */
export function folderPanelRect(itemCount: number): Rect {
  if (!Number.isInteger(itemCount) || itemCount < 1) {
    throw new PhoneLayoutError(`A folder needs at least one item, got ${itemCount}`);
  }
  const { panel, columns } = FOLDER_OVERLAY;
  const rows = Math.ceil(itemCount / columns);
  return {
    x: panel.x,
    y: panel.y,
    width: panel.width,
    height: panel.paddingTop + panel.rowPitch * rows + panel.paddingBottom,
  };
}

/** Panel-relative box of item `index`: the icon on top, its label below. */
export function folderItemRect(index: number): Rect {
  if (!Number.isInteger(index) || index < 0) {
    throw new PhoneLayoutError(`Folder item index ${index} must be a whole number from 0`);
  }
  const { panel, columns, iconCentersX, iconTop, labelWidth, labelDescent } = FOLDER_OVERLAY;
  const centerX = iconCentersX[index % columns];
  if (centerX === undefined) throw new PhoneLayoutError(`Folder column ${index % columns} is not defined`);
  const row = Math.floor(index / columns);
  return {
    x: centerX - labelWidth / 2 - panel.x,
    y: iconTop + panel.rowPitch * row - panel.y,
    width: labelWidth,
    height: LABEL.baselineOffset + labelDescent,
  };
}

/** Where the open panel grows from: the tile's centre, in panel coordinates. */
export function folderTransformOrigin(tile: Rect, panel: Rect): { x: number; y: number } {
  const c = rectCenter(tile);
  return { x: c.x - panel.x, y: c.y - panel.y };
}

// ---- Search & dock ----
export const SEARCH: Rect = { x: 120.2, y: 520.8, width: 59.8, height: 22.8 };
export const SEARCH_GLYPH = { x: 130.2, y: 528.3, width: 6.9, height: 7.2 } as const;
export const SEARCH_TEXT = { x: 140.2, baseline: 535, fontSize: 9.15 } as const;

export const DOCK: Rect & { radius: number } = { x: 9.15, y: 557.3, width: 281.7, height: 83.6, radius: 31 };
export const DOCK_ICON = { size: 48.85, y: 574.7, radius: 12.8, xs: [59.5, 125.7, 191.9] } as const;

/** Position of dock icon `index`. Throws outside 0..2. */
export function dockIconPosition(index: number): Rect {
  assertIndex("Dock icon", index, DOCK_ICON.xs.length);
  return {
    x: DOCK_ICON.xs[index] ?? 0,
    y: DOCK_ICON.y,
    width: DOCK_ICON.size,
    height: DOCK_ICON.size,
  };
}

// ---- Text column ----
/** Only the social icon row is sized here; the paragraphs are styled in `phone.module.css`. */
export const TEXT = {
  socialSize: 36,
  socialGap: 12,
  socialOpacity: 0.4,
} as const;

/** Hover regions for the dock, screen-relative. */
export const TAP_DOCK = { x: 51, y: 566, size: 66, count: 3 } as const;

/** Dock index of the Claude icon, which opens the in-phone chat screen. */
export const CLAUDE_DOCK_INDEX = 0;

/** Dock index of the Maps icon, which opens the in-phone Maps screen. */
export const MAPS_DOCK_INDEX = 2;

/** Dock index of the Safari icon, which opens the in-phone guestbook. */
export const SAFARI_DOCK_INDEX = 1;

/** Hover-region id of dock icon `index`. */
export function dockTapId(index: number): string {
  return `dock-${index}`;
}

/** Hover-region id of the Claude dock icon: skip it in `TapTargets` because the Claude host draws it. */
export const CLAUDE_TAP_ID = dockTapId(CLAUDE_DOCK_INDEX);

/** Hover-region id of the Safari dock icon: skip it in `TapTargets` because the Safari host draws it. */
export const SAFARI_TAP_ID = dockTapId(SAFARI_DOCK_INDEX);

/** Hover-region id of the Maps dock icon: skip it in `TapTargets` because the Maps host draws it. */
export const MAPS_TAP_ID = dockTapId(MAPS_DOCK_INDEX);

/** Hover region of dock icon `index`, screen-relative. Throws outside 0..2. */
export function dockTapRect(index: number): Rect {
  assertIndex("Dock icon", index, TAP_DOCK.count);
  return { x: TAP_DOCK.x + index * TAP_DOCK.size, y: TAP_DOCK.y, width: TAP_DOCK.size, height: TAP_DOCK.size };
}

/** Centre of dock icon `index` in screen coordinates: where a screen opened from the dock grows from. */
export function dockOrigin(index: number): { x: number; y: number } {
  return rectCenter(dockIconPosition(index));
}

/** The dock's glass: white over the wallpaper. */
export const DOCK_GLASS = "rgba(255, 255, 255, 0.17)";

/**
 * The outline the dim layer of `zone` is cut to while `hoveredId` is under the pointer: every
 * hover region of that zone, the hovered one drawn with no size (components/phone/TapDim.tsx).
 * One shape, so neighbouring regions meet with no seam. Every outline of a zone has the same
 * commands, so the browser can transition between them (a delayed switch in phone.module.css).
 */
export function tapDimClipPath(targets: readonly TapTarget[], zone: TapTarget["zone"], hoveredId: string): string {
  const path = targets
    .filter((target) => target.zone === zone)
    .map(({ id, rect: r }) => (id === hoveredId ? `M${r.x} ${r.y}h0v0h0Z` : `M${r.x} ${r.y}h${r.width}v${r.height}h${-r.width}Z`))
    .join("");
  return `path("${path || "M0 0Z"}")`;
}

/**
 * Hover regions over the Home Screen, screen-relative. They are the grid slots
 * plus the dock icons; the slots tile the grid with no gaps or overlaps, so the
 * dimming of the regions that are not hovered reads as one surface.
 */
export function buildTapTargets(): TapTarget[] {
  const slots: TapTarget[] = HOME_SLOTS.map((slot) => ({
    id: slot.id,
    rect: slotRect(slot),
    zone: "screen" as const,
  }));
  const dock: TapTarget[] = Array.from({ length: TAP_DOCK.count }, (_, i) => ({
    id: dockTapId(i),
    rect: dockTapRect(i),
    zone: "dock" as const,
  }));
  return [...slots, ...dock];
}
