/** A colour of ink. */
export type InkId = "black" | "grey" | "red" | "orange" | "yellow" | "green" | "blue" | "purple";

/** An ink, or the eraser, which paints the paper's colour. */
export type PenId = InkId | "eraser";

/** Thin, medium or thick. */
export type StrokeSize = 1 | 2 | 3;

/** One stroke: flat [x0, y0, x1, y1, ...], integers in the 1000 x 750 canvas space. */
export interface Stroke {
  pen: PenId;
  size: StrokeSize;
  points: number[];
}

export interface GuestbookEntry {
  id: string;
  number: number;
  name: string;
  /** ISO 8601 timestamp. */
  createdAt: string;
  /** The written note, or null when the entry is a drawing alone. At least one of `note` and `strokes` is set. */
  note: string | null;
  /** The drawing, or null when the entry is a note alone. */
  strokes: Stroke[] | null;
}

/** What a visitor posts: an empty `note` and an empty `strokes` mean "absent", and at least one must be present. */
export interface EntryDraft {
  name: string;
  note: string;
  strokes: Stroke[];
}

export type PostResult =
  | { status: "posted"; entry: GuestbookEntry }
  /** Moderation refused it. */
  | { status: "rejected" }
  | { status: "rate_limited" }
  /** The visitor already has an entry, so they cannot post again. */
  | { status: "already_signed" }
  | { status: "failed" };

/** The newest entries plus how many are visible in all: `total` can exceed `entries.length` (the list is capped). */
export interface GuestbookList {
  entries: GuestbookEntry[];
  total: number;
}

export interface GuestbookClient {
  list(): Promise<GuestbookList>;
  post(draft: EntryDraft): Promise<PostResult>;
}

export type GuestbookView = "list" | "grid";
export type LoadStatus = "loading" | "ready" | "error";
export type PostStatus = "idle" | "pending" | "rejected" | "rate_limited" | "already_signed" | "failed";

export interface GuestbookState {
  entries: GuestbookEntry[];
  /** How many entries are visible on the wall, which may be more than the `entries` loaded. */
  total: number;
  load: LoadStatus;
  sheetOpen: boolean;
  name: string;
  note: string;
  strokes: Stroke[];
  /** The ink colour. Picking one turns the eraser off. */
  pen: InkId;
  size: StrokeSize;
  /** The eraser is the tool in hand: strokes are made with it, whatever `pen` is. */
  eraser: boolean;
  post: PostStatus;
  justPostedId: string | null;
  /** How the wall is shown. Kept across closing and reopening the app. */
  view: GuestbookView;
  /** The entry a grid tap asked to scroll to and focus in the list; cleared once applied and by `settle`. */
  focusedEntryId: string | null;
  /** True between a `beginStroke` that added a stroke and the pointer ending: only then does `extendStroke` apply. */
  drawing: boolean;
  /** Counts sheet openings, so a post can tell whether the sheet it was sent from is still the one showing. */
  sheetSession: number;
  /** The sheet session and drafts a pending post was sent with; null when nothing is pending. */
  inflight: { session: number; note: string; strokes: Stroke[] } | null;
}

export type GuestbookAction =
  | { type: "loaded"; entries: GuestbookEntry[]; total: number }
  | { type: "loadFailed" }
  | { type: "retryLoad" }
  | { type: "openSheet" }
  | { type: "closeSheet" }
  | { type: "setView"; view: GuestbookView }
  /** A grid tile was tapped: switch to the list and bring that entry into view. */
  | { type: "focusEntry"; id: string }
  | { type: "setName"; name: string }
  | { type: "setNote"; note: string }
  /** Picks an ink colour and puts the eraser down. */
  | { type: "setPen"; pen: InkId }
  | { type: "setSize"; size: StrokeSize }
  | { type: "setEraser"; on: boolean }
  | { type: "beginStroke"; x: number; y: number }
  | { type: "extendStroke"; x: number; y: number }
  /** The pointer lifted, was cancelled or lost capture. */
  | { type: "endStroke" }
  | { type: "undoStroke" }
  | { type: "clearStrokes" }
  | { type: "postStarted" }
  | { type: "postResolved"; result: PostResult }
  /** The screen closed: nothing is fresh any more, so reopening plays no entrance. */
  | { type: "settle" }
  /** The list has scrolled to and focused `focusedEntryId`: it must not do so again. */
  | { type: "entryFocused" };
