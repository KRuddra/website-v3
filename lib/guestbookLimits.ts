/** Every guestbook limit, in one place. */
export const NAME_MAX = 40;
export const NOTE_MAX = 280;
export const MAX_STROKES = 200;
export const MAX_POINTS_PER_STROKE = 1500;
export const MAX_POINTS_PER_DRAWING = 3000;
export const CANVAS_WIDTH = 1000;
export const CANVAS_HEIGHT = 750;
/** Points closer than this to the last kept point are dropped. */
export const MIN_POINT_DISTANCE = 4;
export const ANONYMOUS_NAME = "Anonymous";
/** The note's remaining-characters count shows at or below this many left. */
export const NOTE_COUNT_THRESHOLD = 40;

/** Whole-replay budget and per-stroke floor and gap, in ms. */
export const REPLAY_MAX_MS = 2400;
export const REPLAY_MIN_STROKE_MS = 80;
export const REPLAY_GAP_MS = 60;
/** Canvas units drawn per ms before scaling: a 1000-unit stroke takes about 830ms. */
export const REPLAY_UNITS_PER_MS = 1.2;

/** "Posting…" label timing. */
export const POSTING_LABEL_DELAY_MS = 300;
export const POSTING_LABEL_MIN_MS = 500;
/** Skeleton rows wait this long before showing. */
export const SKELETON_DELAY_MS = 300;
