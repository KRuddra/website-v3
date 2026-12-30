import { describe, expect, it } from "vitest";
import {
  APP_ICON,
  DISCORD_FONT_STACK,
  FRAME_FONT_STACK,
  COLUMN_X,
  DOCK,
  DOCK_ICON,
  FOLDER_OVERLAY,
  GITHUB_GRID,
  GRID,
  HOME_SLOTS,
  LABEL,
  PhoneLayoutError,
  SCREEN,
  SOCIAL_SLOT_ID,
  WEATHER,
  WIDE_WIDGET_WIDTH,
  WIDGET_GAP,
  WIDGET_SIZE,
  buildPlaceholderGithubCells,
  githubCell,
  buildTapTargets,
  dockIconPosition,
  folderItemRect,
  folderMiniIconPosition,
  folderPanelRect,
  folderTransformOrigin,
  getSlot,
  githubCellPosition,
  githubCellRadius,
  rectCenter,
  slotContentRect,
  slotLabelBaseline,
  slotRect,
  topForBaseline,
  weatherTextBlocks,
  SPOTIFY,
  SPOTIFY_SLOT_ID,
} from "@/lib/phoneLayout";
import type { GridSlot, Rect } from "@/types/phone";

const right = (r: Rect) => r.x + r.width;
const bottom = (r: Rect) => r.y + r.height;
const slot = (over: Partial<GridSlot>): GridSlot => ({
  id: "t",
  kind: "app",
  col: 0,
  row: 0,
  colSpan: 1,
  rowSpan: 1,
  ...over,
});

describe("buildPlaceholderGithubCells", () => {
  const cells = buildPlaceholderGithubCells();

  it("fills 7 rows by 17 columns with no empty cell, all without activity", () => {
    expect(cells).toHaveLength(GITHUB_GRID.rows * GITHUB_GRID.columns);
    for (let row = 1; row <= 7; row++) {
      expect(cells.filter((c) => c.row === row)).toHaveLength(17);
    }
    expect(cells.every((c) => c.level === "none")).toBe(true);
  });

  it("has no duplicate cells and keeps rows and columns in range", () => {
    expect(new Set(cells.map((c) => `${c.row},${c.col}`)).size).toBe(cells.length);
    for (const c of cells) {
      expect(c.row).toBeGreaterThanOrEqual(1);
      expect(c.row).toBeLessThanOrEqual(7);
      expect(c.col).toBeGreaterThanOrEqual(1);
      expect(c.col).toBeLessThanOrEqual(17);
    }
  });

  it("puts the large corners at (1,1), (1,17) and (7,1) only", () => {
    const at = (row: number, col: number) => cells.find((c) => c.row === row && c.col === col);
    expect(at(1, 1)?.bigCorner).toBe("top-left");
    expect(at(1, 17)?.bigCorner).toBe("top-right");
    expect(at(7, 1)?.bigCorner).toBe("bottom-left");
    expect(at(7, 17)?.bigCorner).toBeUndefined();
    expect(cells.filter((c) => c.bigCorner)).toHaveLength(3);
  });

  it("does not add a bigCorner key to ordinary cells", () => {
    const ordinary = cells.find((c) => c.row === 4 && c.col === 8);
    expect(ordinary && "bigCorner" in ordinary).toBe(false);
  });
});

describe("githubCell", () => {
  it("adds the large corner only on the three corner positions", () => {
    expect(githubCell(1, 1, "high")).toEqual({ row: 1, col: 1, level: "high", bigCorner: "top-left" });
    expect(githubCell(2, 1, "low")).toEqual({ row: 2, col: 1, level: "low" });
  });
});

describe("GITHUB_GRID.colors", () => {
  it("has the five spec colours, one per level", () => {
    expect(GITHUB_GRID.colors).toEqual({
      none: "#edeff2",
      low: "#b4efc0",
      medium: "#6fe08a",
      high: "#22c545",
      highest: "#00a812",
    });
  });
});

describe("wide widget metrics", () => {
  it("derives the wide width from two square widgets and the gap", () => {
    expect(WIDE_WIDGET_WIDTH).toBeCloseTo(2 * WIDGET_SIZE.width + WIDGET_GAP, 6);
    expect(WIDE_WIDGET_WIDTH).toBeCloseTo(263.1, 6);
  });

  it("centres the GitHub grid in the wide widget", () => {
    const first = githubCellPosition(1, 1);
    const last = githubCellPosition(7, 17);
    expect(first.x).toBeCloseTo(8.05, 6);
    expect(first.y).toBeCloseTo(12.2, 6);
    expect(first.x).toBeCloseTo(WIDE_WIDGET_WIDTH - right(last), 6);
    expect(first.y).toBeCloseTo(WIDGET_SIZE.height - bottom(last), 6);
  });
});

describe("githubCellPosition", () => {
  it("places cells by pitch, relative to the widget", () => {
    expect(githubCellPosition(1, 1)).toMatchObject({ width: 11.8, height: 11.8 });
    expect(githubCellPosition(7, 6).x).toBeCloseTo(githubCellPosition(1, 1).x + 14.7 * 5, 6);
    expect(githubCellPosition(7, 6).y).toBeCloseTo(githubCellPosition(1, 1).y + 14.7 * 6, 6);
  });

  it("keeps every cell inside the wide widget", () => {
    for (const c of buildPlaceholderGithubCells()) {
      const r = githubCellPosition(c.row, c.col);
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.y).toBeGreaterThanOrEqual(0);
      expect(right(r)).toBeLessThanOrEqual(WIDE_WIDGET_WIDTH);
      expect(bottom(r)).toBeLessThanOrEqual(WIDGET_SIZE.height);
    }
  });

  it("throws PhoneLayoutError for out-of-range or fractional input", () => {
    expect(() => githubCellPosition(0, 1)).toThrow(PhoneLayoutError);
    expect(() => githubCellPosition(1, 0)).toThrow(PhoneLayoutError);
    expect(() => githubCellPosition(8, 1)).toThrow(PhoneLayoutError);
    expect(() => githubCellPosition(1, 18)).toThrow(PhoneLayoutError);
    expect(() => githubCellPosition(1.5, 1)).toThrow(PhoneLayoutError);
  });
});

describe("githubCellRadius", () => {
  it("gives only the flagged corner the large radius", () => {
    expect(githubCellRadius("top-left")).toBe("9px 2px 2px 2px");
    expect(githubCellRadius("top-right")).toBe("2px 9px 2px 2px");
    expect(githubCellRadius("bottom-left")).toBe("2px 2px 2px 9px");
    expect(githubCellRadius(undefined)).toBe("2px");
  });
});

describe("PhoneLayoutError", () => {
  it("is an Error subclass with its own name", () => {
    const err = new PhoneLayoutError("boom");
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe("PhoneLayoutError");
    expect(err.message).toBe("boom");
  });
});

describe("slotRect", () => {
  it("sizes blocks from the 69.5 x 75 grid cell", () => {
    expect(slotRect(slot({}))).toEqual({ x: GRID.x, y: GRID.y, width: 69.5, height: 75 });
    expect(slotRect(slot({ col: 2, row: 3 }))).toEqual({ x: 11 + 139, y: 51 + 225, width: 69.5, height: 75 });
  });

  it("scales with the span", () => {
    expect(slotRect(slot({ colSpan: 4, rowSpan: 2 }))).toEqual({ x: 11, y: 51, width: 278, height: 150 });
  });

  it("throws PhoneLayoutError when the slot does not fit the grid", () => {
    expect(() => slotRect(slot({ col: -1 }))).toThrow(PhoneLayoutError);
    expect(() => slotRect(slot({ row: -1 }))).toThrow(PhoneLayoutError);
    expect(() => slotRect(slot({ col: 4 }))).toThrow(PhoneLayoutError);
    expect(() => slotRect(slot({ row: 6 }))).toThrow(PhoneLayoutError);
    expect(() => slotRect(slot({ col: 3, colSpan: 2 }))).toThrow(PhoneLayoutError);
    expect(() => slotRect(slot({ row: 5, rowSpan: 2 }))).toThrow(PhoneLayoutError);
    expect(() => slotRect(slot({ colSpan: 0 }))).toThrow(PhoneLayoutError);
    expect(() => slotRect(slot({ rowSpan: 0.5 }))).toThrow(PhoneLayoutError);
  });

  it("accepts a slot that exactly fills the grid", () => {
    expect(() => slotRect(slot({ colSpan: 4, rowSpan: 6 }))).not.toThrow();
  });
});

describe("slotContentRect", () => {
  it("places the widgets at the design's coordinates", () => {
    const weather = slotContentRect(getSlot("weather"));
    expect(weather.x).toBeCloseTo(18.45, 6);
    expect(weather.y).toBeCloseTo(60.7, 6);
    expect(weather.width).toBeCloseTo(263.1, 6);
    expect(weather.height).toBe(124.4);
    expect(slotContentRect(getSlot("spotify"))).toMatchObject({ x: expect.closeTo(18.45, 6), width: 124.2, height: 124.4 });
    expect(slotContentRect(getSlot("github")).y).toBeCloseTo(360.7, 6);
  });

  it("places the app icons with the existing column offsets and a 48.8px size", () => {
    const social = slotContentRect(getSlot(SOCIAL_SLOT_ID));
    expect(social).toMatchObject({ x: COLUMN_X[2], width: APP_ICON.size, height: APP_ICON.size });
    expect(social.y).toBeCloseTo(211.57, 6);
    expect(slotContentRect(getSlot("notes")).x).toBe(COLUMN_X[3]);
    expect(slotContentRect(getSlot("monkeytype")).y).toBeCloseTo(286.57, 6);
  });

  it("keeps the content inside the slot's block", () => {
    for (const s of HOME_SLOTS) {
      const block = slotRect(s);
      const content = slotContentRect(s);
      expect(content.x).toBeGreaterThanOrEqual(block.x);
      expect(content.y).toBeGreaterThanOrEqual(block.y);
      expect(right(content)).toBeLessThanOrEqual(right(block));
      expect(bottom(content)).toBeLessThanOrEqual(bottom(block));
    }
  });

  it("throws for an icon in a column with no icon offset", () => {
    expect(() => slotContentRect(slot({ col: 5 }))).toThrow(PhoneLayoutError);
  });
});

describe("slotLabelBaseline", () => {
  it("is 137.1px below a widget's top", () => {
    expect(slotLabelBaseline(getSlot("weather"))).toBeCloseTo(197.8, 6);
    expect(slotLabelBaseline(getSlot("spotify"))).toBeCloseTo(60.7 + 150 + 137.1, 6);
  });

  it("is 61.2px below an app icon's top, matching across a row", () => {
    expect(slotLabelBaseline(getSlot("notes"))).toBeCloseTo(slotContentRect(getSlot("notes")).y + LABEL.baselineOffset, 6);
    expect(slotLabelBaseline(getSlot("notes"))).toBeCloseTo(272.8, 1);
    expect(slotLabelBaseline(getSlot("mybjj"))).toBeCloseTo(347.8, 1);
    expect(slotLabelBaseline(getSlot("mybjj"))).toBeCloseTo(slotLabelBaseline(getSlot("spotify")), 0);
  });
});

describe("HOME_SLOTS", () => {
  it("has unique ids and exactly one folder", () => {
    const ids = HOME_SLOTS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(HOME_SLOTS.filter((s) => s.kind === "folder").map((s) => s.id)).toEqual([SOCIAL_SLOT_ID]);
  });

  it("sizes each kind consistently: wide 4x2, square 2x2, app and folder 1x1", () => {
    const span = { wideWidget: [4, 2], squareWidget: [2, 2], app: [1, 1], folder: [1, 1] } as const;
    for (const s of HOME_SLOTS) expect([s.colSpan, s.rowSpan]).toEqual(span[s.kind]);
  });

  it("is valid for every layout helper", () => {
    for (const s of HOME_SLOTS) {
      expect(() => slotRect(s)).not.toThrow();
      expect(() => slotContentRect(s)).not.toThrow();
      expect(() => slotLabelBaseline(s)).not.toThrow();
    }
  });

  it("getSlot returns the slot with the requested id", () => {
    for (const s of HOME_SLOTS) expect(getSlot(s.id).id).toBe(s.id);
  });

  it("covers every grid cell exactly once", () => {
    const owner = new Map<string, string>();
    for (const s of HOME_SLOTS) {
      for (let c = s.col; c < s.col + s.colSpan; c++) {
        for (let r = s.row; r < s.row + s.rowSpan; r++) {
          const key = `${c},${r}`;
          expect(owner.has(key)).toBe(false);
          owner.set(key, s.id);
        }
      }
    }
    expect(owner.size).toBe(GRID.columns * GRID.rows);
  });

  it("getSlot throws PhoneLayoutError for an unknown id", () => {
    expect(() => getSlot("nope")).toThrow(PhoneLayoutError);
    expect(() => getSlot("")).toThrow(PhoneLayoutError);
  });
});

describe("folder overlay layout", () => {
  it("sizes the panel as 20 + 75 per row + 5", () => {
    expect(folderPanelRect(3)).toEqual({ x: 24, y: 200, width: 252, height: 100 });
    expect(folderPanelRect(4).height).toBe(175);
    expect(folderPanelRect(9).height).toBe(250);
  });

  it("throws for a folder with no items", () => {
    expect(() => folderPanelRect(0)).toThrow(PhoneLayoutError);
    expect(() => folderPanelRect(-1)).toThrow(PhoneLayoutError);
    expect(() => folderPanelRect(1.5)).toThrow(PhoneLayoutError);
  });

  it("centres items on 79.3, 150 and 220.7 (screen) with 75px row pitch", () => {
    const panel = folderPanelRect(6);
    const centre = (i: number) => panel.x + rectCenter(folderItemRect(i)).x;
    expect(centre(0)).toBeCloseTo(79.3, 6);
    expect(centre(1)).toBeCloseTo(150, 6);
    expect(centre(2)).toBeCloseTo(220.7, 6);
    expect(folderItemRect(3).y - folderItemRect(0).y).toBe(75);
    expect(panel.y + folderItemRect(0).y).toBe(220);
  });

  it("keeps the items inside the panel", () => {
    const panel = folderPanelRect(9);
    for (let i = 0; i < 9; i++) {
      const r = folderItemRect(i);
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(right(r)).toBeLessThanOrEqual(panel.width);
      expect(bottom(r)).toBeLessThanOrEqual(panel.height);
    }
  });

  it("throws for a negative or fractional item index", () => {
    expect(() => folderItemRect(-1)).toThrow(PhoneLayoutError);
    expect(() => folderItemRect(0.5)).toThrow(PhoneLayoutError);
  });

  it("grows the panel from the tile's centre in panel coordinates", () => {
    const tile = slotContentRect(getSlot(SOCIAL_SLOT_ID));
    const origin = folderTransformOrigin(tile, folderPanelRect(3));
    expect(origin.x).toBeCloseTo(185 - 24, 6);
    expect(origin.y).toBeCloseTo(236 - 200, 1);
  });
});

describe("folderMiniIconPosition", () => {
  it("places mini icons on a 3x3 grid", () => {
    expect(folderMiniIconPosition(0)).toMatchObject({ x: 6.9, y: 7.5, width: 10.4, height: 10.4 });
    expect(folderMiniIconPosition(2)).toMatchObject({ x: 31.7, y: 7.5 });
    expect(folderMiniIconPosition(3)).toMatchObject({ x: 6.9, y: 19.8 });
    expect(folderMiniIconPosition(8)).toMatchObject({ x: 31.7, y: 32 });
  });

  it("keeps all nine icons inside the tile", () => {
    for (let i = 0; i < 9; i++) {
      const r = folderMiniIconPosition(i);
      expect(right(r)).toBeLessThanOrEqual(APP_ICON.size);
      expect(bottom(r)).toBeLessThanOrEqual(APP_ICON.size);
    }
  });

  it("throws PhoneLayoutError out of range", () => {
    expect(() => folderMiniIconPosition(9)).toThrow(PhoneLayoutError);
    expect(() => folderMiniIconPosition(-1)).toThrow(PhoneLayoutError);
    expect(() => folderMiniIconPosition(1.5)).toThrow(PhoneLayoutError);
  });
});

describe("dockIconPosition", () => {
  it("places first and last dock icons", () => {
    expect(dockIconPosition(0)).toEqual({ x: 59.5, y: 574.7, width: 48.85, height: 48.85 });
    expect(dockIconPosition(2).x).toBe(191.9);
  });

  it("keeps icons inside the dock", () => {
    const last = dockIconPosition(2);
    expect(right(last)).toBeLessThanOrEqual(9.15 + 281.7);
    expect(bottom(last)).toBeLessThanOrEqual(557.3 + 83.6);
  });

  it("throws PhoneLayoutError out of range", () => {
    expect(() => dockIconPosition(3)).toThrow(PhoneLayoutError);
    expect(() => dockIconPosition(-1)).toThrow(PhoneLayoutError);
  });
});

describe("weather layout", () => {
  it("keeps the hourly strip and the right block inside the widget with equal side margins", () => {
    expect(WEATHER.strip.x).toBe(WEATHER.paddingX);
    expect(right({ x: WEATHER.strip.x, y: 0, width: WEATHER.strip.width, height: 0 })).toBeCloseTo(249.1, 6);
    expect(WEATHER.rightInset).toBeCloseTo(WEATHER.paddingX, 6);
  });

  it("keeps the stack dots clear of the content, inside the widget", () => {
    const dotRight = WEATHER.dots.x + WEATHER.dots.size;
    expect(WEATHER.dots.x).toBeGreaterThan(249.1);
    expect(dotRight).toBeLessThanOrEqual(WIDE_WIDGET_WIDTH);
    expect((WEATHER.dots.tops[0] + WEATHER.dots.tops[1] + WEATHER.dots.size) / 2).toBeCloseTo(WIDGET_SIZE.height / 2, 6);
  });
});

describe("weather text blocks", () => {
  const blocks = weatherTextBlocks();
  const names = Object.keys(blocks) as Array<keyof typeof blocks>;
  const overlaps = (a: Rect, b: Rect) =>
    a.x < right(b) && b.x < right(a) && a.y < bottom(b) && b.y < bottom(a);
  const dotRects: Rect[] = WEATHER.dots.tops.map((top) => ({ x: WEATHER.dots.x, y: top, width: WEATHER.dots.size, height: WEATHER.dots.size }));

  it("fits every block, at its widest, inside the widget and left of the content edge", () => {
    for (const name of names) {
      const r = blocks[name];
      expect(r.x, name).toBeGreaterThanOrEqual(0);
      expect(r.y, name).toBeGreaterThanOrEqual(0);
      expect(right(r), name).toBeLessThanOrEqual(WIDE_WIDGET_WIDTH - WEATHER.rightInset + 1e-9);
      expect(bottom(r), name).toBeLessThanOrEqual(WEATHER.strip.y);
    }
  });

  it("does not overlap any block with another", () => {
    for (const a of names) {
      for (const b of names) {
        if (a >= b) continue;
        expect(overlaps(blocks[a], blocks[b]), `${a} and ${b}`).toBe(false);
      }
    }
  });

  it("keeps the blocks clear of the stack dots", () => {
    for (const name of names) {
      for (const dot of dotRects) expect(overlaps(blocks[name], dot), name).toBe(false);
    }
  });

  it("keeps the temperature at least 40px clear of the right block", () => {
    expect(blocks.condition.x - right(blocks.temperature)).toBeGreaterThanOrEqual(40);
    expect(blocks.range.x - right(blocks.temperature)).toBeGreaterThanOrEqual(40);
  });

  it("ends the city well short of the corner glyph", () => {
    expect(blocks.glyph.x - right(blocks.city)).toBeGreaterThanOrEqual(50);
  });

  it("fits an hourly column's three lines inside the strip, in order", () => {
    const { hour, strip } = WEATHER;
    expect(hour.timeTop + hour.timeLineHeight).toBeLessThanOrEqual(hour.glyphTop);
    expect(hour.glyphTop + hour.glyphSize).toBeLessThanOrEqual(hour.temperatureTop);
    expect(hour.temperatureTop + hour.temperatureLineHeight).toBeLessThanOrEqual(strip.height);
    expect(strip.y + strip.height).toBeLessThanOrEqual(WIDGET_SIZE.height);
  });

  it("has an attribution line that is a 24px target with the specified gap", () => {
    const { attribution } = WEATHER;
    expect(attribution.lineHeight + 2 * attribution.paddingY).toBe(24);
    expect(attribution.marginTop).toBe(12);
  });
});

describe("topForBaseline", () => {
  it("matches the formula for known values", () => {
    // content = 1.19 * 13 = 15.47; top = 27 - (14 - 15.47)/2 - 0.95*13
    expect(topForBaseline(27, 13, 14)).toBeCloseTo(27 + 0.735 - 12.35);
  });

  it("shifts one-for-one with the baseline", () => {
    expect(topForBaseline(100, 10, 12) - topForBaseline(50, 10, 12)).toBeCloseTo(50);
  });

  it("moves down by half the extra leading when line height grows", () => {
    expect(topForBaseline(50, 10, 20) - topForBaseline(50, 10, 10)).toBeCloseTo(-5);
  });
});

describe("buildTapTargets", () => {
  const targets = buildTapTargets();
  const byId = Object.fromEntries(targets.map((t) => [t.id, t.rect]));

  it("covers the seven slots and three dock apps", () => {
    expect(targets.map((t) => t.id)).toEqual([
      "weather",
      "spotify",
      "folder-social",
      "notes",
      "mybjj",
      "monkeytype",
      "github",
      "dock-0",
      "dock-1",
      "dock-2",
    ]);
  });

  it("keeps every region inside the screen", () => {
    for (const { rect } of targets) {
      expect(rect.x).toBeGreaterThanOrEqual(0);
      expect(rect.y).toBeGreaterThanOrEqual(0);
      expect(right(rect)).toBeLessThanOrEqual(SCREEN.width);
      expect(bottom(rect)).toBeLessThanOrEqual(SCREEN.height);
    }
  });

  it("tiles the grid with no gaps or overlaps", () => {
    const grid = targets.filter((t) => t.zone === "screen");
    const area = grid.reduce((sum, t) => sum + t.rect.width * t.rect.height, 0);
    expect(area).toBeCloseTo(GRID.columns * GRID.cell.width * GRID.rows * GRID.cell.height, 6);
    for (const a of grid) {
      for (const b of grid) {
        if (a === b) continue;
        const overlaps =
          a.rect.x < right(b.rect) - 1e-9 &&
          b.rect.x < right(a.rect) - 1e-9 &&
          a.rect.y < bottom(b.rect) - 1e-9 &&
          b.rect.y < bottom(a.rect) - 1e-9;
        expect(overlaps).toBe(false);
      }
    }
  });

  it("puts each region over the thing it belongs to", () => {
    const contains = (outer: Rect, inner: Rect) =>
      outer.x <= inner.x && outer.y <= inner.y && right(outer) >= right(inner) && bottom(outer) >= bottom(inner);
    for (const s of HOME_SLOTS) expect(contains(byId[s.id], slotContentRect(s))).toBe(true);
    for (let i = 0; i < 3; i++) expect(contains(byId[`dock-${i}`], dockIconPosition(i))).toBe(true);
  });

  it("marks only the dock regions as dock", () => {
    expect(targets.filter((t) => t.zone === "dock").map((t) => t.id)).toEqual(["dock-0", "dock-1", "dock-2"]);
  });
});

// ---- Invariants added in review ----
const overlaps = (a: Rect, b: Rect) =>
  a.x < right(b) - 1e-9 && b.x < right(a) - 1e-9 && a.y < bottom(b) - 1e-9 && b.y < bottom(a) - 1e-9;
const insideRect = (outer: Rect, inner: Rect) =>
  inner.x >= outer.x - 1e-9 && inner.y >= outer.y - 1e-9 && right(inner) <= right(outer) + 1e-9 && bottom(inner) <= bottom(outer) + 1e-9;
const pairs = <T,>(items: T[]): Array<[T, T]> =>
  items.flatMap((a, i) => items.slice(i + 1).map((b): [T, T] => [a, b]));

describe("home grid geometry", () => {
  it("fits the whole grid inside the screen", () => {
    const grid: Rect = {
      x: GRID.x,
      y: GRID.y,
      width: GRID.columns * GRID.cell.width,
      height: GRID.rows * GRID.cell.height,
    };
    expect(insideRect({ x: 0, y: 0, width: SCREEN.width, height: SCREEN.height }, grid)).toBe(true);
  });

  it("keeps the grid clear of the dock", () => {
    expect(GRID.y + GRID.rows * GRID.cell.height).toBeLessThanOrEqual(DOCK.y);
  });

  it("has one icon offset per grid column, each icon inside its own column", () => {
    expect(COLUMN_X).toHaveLength(GRID.columns);
    COLUMN_X.forEach((x, col) => {
      const columnLeft = GRID.x + col * GRID.cell.width;
      expect(x).toBeGreaterThanOrEqual(columnLeft);
      expect(x + APP_ICON.size).toBeLessThanOrEqual(columnLeft + GRID.cell.width);
    });
  });
});

describe("slot hover regions", () => {
  const screen: Rect = { x: 0, y: 0, width: SCREEN.width, height: SCREEN.height };

  it("stay inside the 300x650 screen", () => {
    for (const s of HOME_SLOTS) expect(insideRect(screen, slotRect(s))).toBe(true);
  });

  it("never overlap one another", () => {
    for (const [a, b] of pairs([...HOME_SLOTS])) {
      expect(overlaps(slotRect(a), slotRect(b)), `${a.id} vs ${b.id}`).toBe(false);
    }
  });

  it("tile the grid: every cell centre is inside exactly one region", () => {
    for (let col = 0; col < GRID.columns; col++) {
      for (let row = 0; row < GRID.rows; row++) {
        const cx = GRID.x + (col + 0.5) * GRID.cell.width;
        const cy = GRID.y + (row + 0.5) * GRID.cell.height;
        const hits = HOME_SLOTS.filter((s) => {
          const r = slotRect(s);
          return cx > r.x && cx < right(r) && cy > r.y && cy < bottom(r);
        });
        expect(hits, `cell ${col},${row}`).toHaveLength(1);
      }
    }
  });

  it("do not overlap the dock regions, which are also on screen", () => {
    const targets = buildTapTargets();
    const dock = targets.filter((t) => t.zone === "dock");
    const home = targets.filter((t) => t.zone === "screen");
    for (const d of dock) {
      expect(insideRect(screen, d.rect)).toBe(true);
      for (const h of home) expect(overlaps(d.rect, h.rect), `${d.id} vs ${h.id}`).toBe(false);
    }
    for (const [a, b] of pairs(dock)) expect(overlaps(a.rect, b.rect)).toBe(false);
  });

  it("have unique ids", () => {
    const ids = buildTapTargets().map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("slot content and labels", () => {
  it("every content rect lies inside its slot's hover rect", () => {
    for (const s of HOME_SLOTS) {
      expect(insideRect(slotRect(s), slotContentRect(s)), s.id).toBe(true);
    }
  });

  it("no two content rects overlap", () => {
    for (const [a, b] of pairs([...HOME_SLOTS])) {
      expect(overlaps(slotContentRect(a), slotContentRect(b)), `${a.id} vs ${b.id}`).toBe(false);
    }
  });

  it("every label baseline sits below its content and inside its own hover rect", () => {
    for (const s of HOME_SLOTS) {
      const baseline = slotLabelBaseline(s);
      expect(baseline, s.id).toBeGreaterThan(bottom(slotContentRect(s)));
      expect(baseline, s.id).toBeLessThan(bottom(slotRect(s)));
    }
  });

  it("every label clears the top of any content directly below it", () => {
    for (const s of HOME_SLOTS) {
      const content = slotContentRect(s);
      const baseline = slotLabelBaseline(s);
      for (const other of HOME_SLOTS) {
        if (other === s) continue;
        const below = slotContentRect(other);
        const sameColumns = below.x < right(content) && content.x < right(below);
        if (sameColumns && below.y >= bottom(content)) {
          expect(baseline, `${s.id} label vs ${other.id}`).toBeLessThan(below.y);
        }
      }
    }
  });

  it("labels in one row of apps share a baseline", () => {
    const apps = HOME_SLOTS.filter((s) => s.kind === "app" || s.kind === "folder");
    for (const [a, b] of pairs(apps)) {
      if (a.row === b.row) expect(slotLabelBaseline(a)).toBeCloseTo(slotLabelBaseline(b), 6);
    }
  });

  it("moves content and label down together when a slot moves down a row", () => {
    const a = slotContentRect(slot({ row: 1 }));
    const b = slotContentRect(slot({ row: 2 }));
    expect(b.y - a.y).toBeCloseTo(GRID.cell.height, 6);
    expect(slotLabelBaseline(slot({ row: 2 })) - slotLabelBaseline(slot({ row: 1 }))).toBeCloseTo(GRID.cell.height, 6);
  });
});

describe("GitHub grid", () => {
  const all = Array.from({ length: GITHUB_GRID.rows * GITHUB_GRID.columns }, (_, i) => {
    const row = Math.floor(i / GITHUB_GRID.columns) + 1;
    const col = (i % GITHUB_GRID.columns) + 1;
    return { row, col, rect: githubCellPosition(row, col) };
  });

  it("is 17 columns by 7 rows", () => {
    expect(GITHUB_GRID.columns).toBe(17);
    expect(GITHUB_GRID.rows).toBe(7);
    expect(all).toHaveLength(119);
  });

  it("fits inside the wide widget, using all of the margin symmetrically", () => {
    const widget: Rect = { x: 0, y: 0, width: WIDE_WIDGET_WIDTH, height: WIDGET_SIZE.height };
    for (const c of all) expect(insideRect(widget, c.rect), `${c.row},${c.col}`).toBe(true);
  });

  it("has cells that never overlap and are left-to-right, top-to-bottom", () => {
    for (const a of all) {
      const east = all.find((c) => c.row === a.row && c.col === a.col + 1);
      const south = all.find((c) => c.row === a.row + 1 && c.col === a.col);
      if (east) {
        expect(east.rect.x).toBeGreaterThanOrEqual(right(a.rect));
        expect(east.rect.y).toBeCloseTo(a.rect.y, 6);
      }
      if (south) {
        expect(south.rect.y).toBeGreaterThanOrEqual(bottom(a.rect));
        expect(south.rect.x).toBeCloseTo(a.rect.x, 6);
      }
    }
  });

  it("buildPlaceholderGithubCells only yields positions githubCellPosition accepts", () => {
    for (const c of buildPlaceholderGithubCells()) expect(() => githubCellPosition(c.row, c.col)).not.toThrow();
  });

  it("buildPlaceholderGithubCells yields row-major order with every level a known colour", () => {
    const cells = buildPlaceholderGithubCells();
    const keys = cells.map((c) => c.row * 100 + c.col);
    expect(keys).toEqual([...keys].sort((x, y) => x - y));
    for (const c of cells) expect(Object.keys(GITHUB_GRID.colors)).toContain(c.level);
  });

  it("githubCellPosition rejects NaN, Infinity and negative input", () => {
    for (const bad of [NaN, Infinity, -1, -0.5]) {
      expect(() => githubCellPosition(bad, 1)).toThrow(PhoneLayoutError);
      expect(() => githubCellPosition(1, bad)).toThrow(PhoneLayoutError);
    }
  });
});

describe("layout helpers reject out-of-range input with PhoneLayoutError", () => {
  const bad: GridSlot[] = [
    slot({ col: -1 }),
    slot({ row: -1 }),
    slot({ col: GRID.columns }),
    slot({ row: GRID.rows }),
    slot({ colSpan: GRID.columns + 1 }),
    slot({ colSpan: 0 }),
    slot({ rowSpan: -1 }),
    slot({ col: NaN }),
    slot({ colSpan: Infinity }),
    slot({ row: 0.5 }),
  ];

  it.each([
    ["slotRect", slotRect],
    ["slotContentRect", slotContentRect],
    ["slotLabelBaseline", slotLabelBaseline],
  ] as const)("%s throws for a slot that does not fit", (_name, fn) => {
    for (const s of bad) expect(() => fn(s), JSON.stringify(s)).toThrow(PhoneLayoutError);
  });

  it("indexed helpers throw for NaN, Infinity and out-of-range indices", () => {
    for (const i of [NaN, Infinity, -1]) {
      expect(() => dockIconPosition(i)).toThrow(PhoneLayoutError);
      expect(() => folderMiniIconPosition(i)).toThrow(PhoneLayoutError);
      expect(() => folderItemRect(i)).toThrow(PhoneLayoutError);
    }
    expect(() => dockIconPosition(DOCK_ICON.xs.length)).toThrow(PhoneLayoutError);
    expect(() => folderMiniIconPosition(9)).toThrow(PhoneLayoutError);
  });

  it("folderPanelRect throws for NaN, zero, negative and fractional counts", () => {
    for (const n of [NaN, 0, -3, 2.5]) expect(() => folderPanelRect(n)).toThrow(PhoneLayoutError);
  });
});

describe("folder overlay invariants", () => {
  it("keeps the open panel on screen for 1 to 9 items", () => {
    const screen: Rect = { x: 0, y: 0, width: SCREEN.width, height: SCREEN.height };
    for (let n = 1; n <= 9; n++) expect(insideRect(screen, folderPanelRect(n)), `${n} items`).toBe(true);
  });

  it("grows the panel by one row pitch per three items", () => {
    expect(folderPanelRect(1).height).toBe(folderPanelRect(3).height);
    expect(folderPanelRect(4).height - folderPanelRect(3).height).toBe(FOLDER_OVERLAY.panel.rowPitch);
  });

  it("lays out folder items without overlap and inside the panel", () => {
    const panel = folderPanelRect(9);
    const local: Rect = { x: 0, y: 0, width: panel.width, height: panel.height };
    const rects = Array.from({ length: 9 }, (_, i) => folderItemRect(i));
    for (const r of rects) expect(insideRect(local, r)).toBe(true);
    for (const [a, b] of pairs(rects)) expect(overlaps(a, b)).toBe(false);
  });

  it("keeps the folder title above the panel", () => {
    expect(FOLDER_OVERLAY.title.baseline).toBeLessThan(FOLDER_OVERLAY.panel.y);
  });

  it("transform origin is the tile centre expressed in panel coordinates", () => {
    const tile: Rect = { x: 100, y: 300, width: 40, height: 40 };
    const panel = folderPanelRect(3);
    expect(folderTransformOrigin(tile, panel)).toEqual({ x: 120 - panel.x, y: 320 - panel.y });
  });
});

describe("Spotify widget layout", () => {
  it("uses the slot id the page and hover layer share", () => {
    expect(SPOTIFY_SLOT_ID).toBe("spotify");
    expect(getSlot(SPOTIFY_SLOT_ID).kind).toBe("squareWidget");
  });

  it("keeps the text block clear of the control and inside the widget at the maximum height", () => {
    const right = SPOTIFY.textX + SPOTIFY.textWidth;
    expect(right).toBeLessThan(SPOTIFY.play.x);
    const lines = SPOTIFY.maxTitleLines + 1;
    const top = topForBaseline(SPOTIFY.titleBaseline, SPOTIFY.fontSize, SPOTIFY.lineHeight);
    expect(top + lines * SPOTIFY.lineHeight).toBeLessThan(WIDGET_SIZE.height);
  });

  it("centres the pause bars in the control circle", () => {
    const { pause, play } = SPOTIFY;
    const [first, second] = pause.xs;
    expect(first).toBeDefined();
    expect(second).toBeDefined();
    const left = first ?? 0;
    const right = (second ?? 0) + pause.barWidth;
    expect((left + right) / 2).toBeCloseTo(play.size / 2, 6);
    expect(pause.y + pause.barHeight / 2).toBeCloseTo(play.size / 2, 6);
  });
});

describe("font stacks", () => {
  it("pins the system frame stack", () => {
    expect(FRAME_FONT_STACK).toBe(
      '-apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, system-ui, sans-serif',
    );
    expect(FRAME_FONT_STACK.startsWith("-apple-system")).toBe(true);
  });

  it("Discord stack leads with gg sans, then the next/font variable before generic fallbacks", () => {
    expect(DISCORD_FONT_STACK.startsWith('"gg sans"')).toBe(true);
    const variableAt = DISCORD_FONT_STACK.indexOf("var(--font-discord-fallback)");
    expect(variableAt).toBeGreaterThan(-1);
    for (const fallback of ['"Noto Sans"', "Helvetica", "Arial"]) {
      expect(DISCORD_FONT_STACK.indexOf(fallback)).toBeGreaterThan(variableAt);
    }
    expect(DISCORD_FONT_STACK.endsWith(", sans-serif")).toBe(true);
  });
});
