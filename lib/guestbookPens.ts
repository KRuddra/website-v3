import type { InkId, PenId, StrokeSize } from "@/types/guestbook";

/** Inks in the order the colour row shows them. Each is at least 3:1 against the white paper. */
export const INKS: readonly { id: InkId; label: string; color: string }[] = [
  { id: "black", label: "Black", color: "#18181b" },
  { id: "grey", label: "Grey", color: "#71717a" },
  { id: "red", label: "Red", color: "#dc2626" },
  { id: "orange", label: "Orange", color: "#ea580c" },
  // A darker gold: a true yellow cannot reach 3:1 on white.
  { id: "yellow", label: "Yellow", color: "#c58300" },
  { id: "green", label: "Green", color: "#16a34a" },
  { id: "blue", label: "Blue", color: "#1d4ed8" },
  { id: "purple", label: "Purple", color: "#9333ea" },
];

/**
 * The paper every drawing sits on (the pad, the wall sheet and the grid tile all use it) and so the
 * eraser's colour. The stylesheet's `--gb-paper` is the same white; the eraser is drawn with that
 * variable on screen, so the two can never disagree there.
 */
export const PAPER_COLOR = "#ffffff";

export const STROKE_SIZES: readonly StrokeSize[] = [1, 2, 3];
export const SIZE_LABELS: Record<StrokeSize, string> = { 1: "Thin", 2: "Medium", 3: "Thick" };
/** What an old stroke, saved before sizes existed, is treated as. */
export const DEFAULT_SIZE: StrokeSize = 1;

/** Line width in the 1000 x 750 canvas space; thin is about what the single fixed pen used to draw. */
export const PEN_WIDTHS: Record<StrokeSize, number> = { 1: 6, 2: 16, 3: 30 };
/** The eraser is a little wider than the pen of the same size. */
export const ERASER_WIDTHS: Record<StrokeSize, number> = { 1: 10, 2: 24, 3: 44 };

const PEN_IDS: readonly string[] = [...INKS.map((ink) => ink.id), "eraser"];

export function isPenId(value: unknown): value is PenId {
  return typeof value === "string" && PEN_IDS.includes(value);
}

export function isStrokeSize(value: unknown): value is StrokeSize {
  return value === 1 || value === 2 || value === 3;
}

/** A size from outside: missing means an older stroke (size 1); anything else that is not 1, 2 or 3 is undefined. */
export function readStrokeSize(value: unknown): StrokeSize | undefined {
  if (value === undefined) return DEFAULT_SIZE;
  return isStrokeSize(value) ? value : undefined;
}

export function strokeWidthOf(pen: PenId, size: StrokeSize): number {
  return pen === "eraser" ? ERASER_WIDTHS[size] : PEN_WIDTHS[size];
}

/** The ink's hex colour; the eraser's is the paper's. */
export function penColor(pen: PenId): string {
  return INKS.find((ink) => ink.id === pen)?.color ?? PAPER_COLOR;
}
