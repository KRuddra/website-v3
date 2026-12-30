import type { EntryDraft, GuestbookAction, GuestbookEntry, GuestbookState, PostResult, PostStatus, Stroke } from "@/types/guestbook";
import { normalizeName, normalizeNote } from "./guestbook";
import { MAX_STROKES, MAX_POINTS_PER_DRAWING } from "./guestbookLimits";
import { DEFAULT_SIZE } from "./guestbookPens";
import { appendPoint, hasInk, totalPoints } from "./guestbookStrokes";

export const INITIAL_GUESTBOOK_STATE: GuestbookState = {
  entries: [],
  total: 0,
  load: "loading",
  sheetOpen: false,
  name: "",
  note: "",
  strokes: [],
  pen: "black",
  size: DEFAULT_SIZE,
  eraser: false,
  post: "idle",
  justPostedId: null,
  view: "list",
  focusedEntryId: null,
  drawing: false,
  sheetSession: 0,
  inflight: null,
};

function edited(state: GuestbookState, change: Partial<GuestbookState>): GuestbookState {
  return { ...state, ...change, post: "idle" };
}

/** Actions that change the draft or how it is drawn: ignored while a post is in flight. */
function isDraftEdit(action: GuestbookAction): boolean {
  switch (action.type) {
    case "setName":
    case "setNote":
    case "setPen":
    case "setSize":
    case "setEraser":
    case "beginStroke":
    case "extendStroke":
    case "undoStroke":
    case "clearStrokes":
      return true;
    default:
      return false;
  }
}

function beginStroke(state: GuestbookState, x: number, y: number): GuestbookState {
  if (state.strokes.length >= MAX_STROKES) return state;
  const budget = MAX_POINTS_PER_DRAWING - totalPoints(state.strokes);
  const pen = state.eraser ? "eraser" : state.pen;
  const stroke = appendPoint({ pen, size: state.size, points: [] }, x, y, budget);
  if (stroke.points.length === 0) return state;
  return edited(state, { strokes: [...state.strokes, stroke], drawing: true });
}

function extendStroke(state: GuestbookState, x: number, y: number): GuestbookState {
  if (!state.drawing) return state;
  const last = state.strokes[state.strokes.length - 1];
  if (!last) return state;
  const budget = MAX_POINTS_PER_DRAWING - totalPoints(state.strokes);
  const next = appendPoint(last, x, y, budget);
  if (next === last) return state;
  const strokes: Stroke[] = [...state.strokes.slice(0, -1), next];
  return edited(state, { strokes });
}

/** Entries already here that the loaded list lacks (posted before it arrived) stay on top. */
function mergeLoaded(current: GuestbookEntry[], loaded: GuestbookEntry[]): GuestbookEntry[] {
  const known = new Set(loaded.map((entry) => entry.id));
  return [...current.filter((entry) => !known.has(entry.id)), ...loaded];
}

/** Entries posted before the list arrived are not in the server's total yet, so they are added to it. */
function loaded(state: GuestbookState, entries: GuestbookEntry[], total: number): GuestbookState {
  const merged = mergeLoaded(state.entries, entries);
  return { ...state, entries: merged, total: total + (merged.length - entries.length), load: "ready" };
}

/** Each part of the posted draft is cleared only if it is still the one that was sent. */
function clearPostedDraft(state: GuestbookState): Partial<GuestbookState> {
  const sent = state.inflight;
  if (sent === null) return { note: "", strokes: [] };
  return {
    ...(sent.note === state.note ? { note: "" } : {}),
    ...(sent.strokes === state.strokes ? { strokes: [] } : {}),
  };
}

function resolvePost(state: GuestbookState, result: PostResult): GuestbookState {
  if (result.status !== "posted") return { ...state, post: result.status, inflight: null };
  const { entry } = result;
  // A sheet the visitor closed and reopened since sending is a different sheet: leave it be.
  const sameSheet = state.inflight === null || state.inflight.session === state.sheetSession;
  return {
    ...state,
    ...clearPostedDraft(state),
    entries: [entry, ...state.entries],
    total: state.total + 1,
    sheetOpen: sameSheet ? false : state.sheetOpen,
    post: "idle",
    inflight: null,
    justPostedId: entry.id,
    // A post made from the grid shows up in the list, where the new-entry motion and replay play.
    view: "list",
    focusedEntryId: null,
  };
}

function openSheet(state: GuestbookState): GuestbookState {
  if (state.sheetOpen) return state;
  return { ...state, sheetOpen: true, sheetSession: state.sheetSession + 1 };
}

/** Closing drops an old message, but a pending post keeps its state. */
function closeSheet(state: GuestbookState): GuestbookState {
  return { ...state, sheetOpen: false, drawing: false, post: state.post === "pending" ? "pending" : "idle" };
}

function startPost(state: GuestbookState): GuestbookState {
  const inflight = { session: state.sheetSession, note: state.note, strokes: state.strokes };
  return { ...state, post: "pending", drawing: false, inflight };
}

export function guestbookReducer(state: GuestbookState, action: GuestbookAction): GuestbookState {
  if (state.post === "pending" && isDraftEdit(action)) return state;
  switch (action.type) {
    case "loaded":
      return loaded(state, action.entries, action.total);
    case "loadFailed":
      return { ...state, load: "error" };
    case "retryLoad":
      return { ...state, load: "loading" };
    case "openSheet":
      return openSheet(state);
    case "closeSheet":
      return closeSheet(state);
    case "setView":
      // The entry that was fresh must not remount as fresh when the list comes back.
      return { ...state, view: action.view, justPostedId: null, focusedEntryId: null };
    case "focusEntry":
      return { ...state, view: "list", justPostedId: null, focusedEntryId: action.id };
    case "entryFocused":
      return state.focusedEntryId === null ? state : { ...state, focusedEntryId: null };
    case "setName":
      return edited(state, { name: action.name });
    case "setNote":
      return edited(state, { note: action.note });
    case "setPen":
      return { ...state, pen: action.pen, eraser: false };
    case "setSize":
      return { ...state, size: action.size };
    case "setEraser":
      return { ...state, eraser: action.on };
    case "beginStroke":
      return beginStroke(state, action.x, action.y);
    case "extendStroke":
      return extendStroke(state, action.x, action.y);
    case "endStroke":
      return state.drawing ? { ...state, drawing: false } : state;
    case "undoStroke":
      return state.strokes.length === 0 ? state : edited(state, { strokes: state.strokes.slice(0, -1), drawing: false });
    case "clearStrokes":
      return state.strokes.length === 0 ? state : edited(state, { strokes: [], drawing: false });
    case "postStarted":
      return startPost(state);
    case "postResolved":
      return resolvePost(state, action.result);
    case "settle":
      return state.justPostedId === null && state.focusedEntryId === null ? state : { ...state, justPostedId: null, focusedEntryId: null };
  }
}

/** True when there is a drawing with ink or a note with visible text, and no post is in flight. Eraser strokes alone are no drawing. */
export function canPost(state: GuestbookState): boolean {
  if (state.post === "pending") return false;
  return hasInk(state.strokes) || normalizeNote(state.note) !== "";
}

/** The draft to send, or null when there is nothing to post. A note with no visible text is sent as empty. */
export function buildDraft(state: GuestbookState): EntryDraft | null {
  if (!canPost(state)) return null;
  return { name: normalizeName(state.name), note: normalizeNote(state.note), strokes: hasInk(state.strokes) ? state.strokes : [] };
}

/** The line under the Post button for a failed attempt; empty otherwise. Each fits the sheet's one 13px line (276px) with room to spare. */
export function postMessage(post: PostStatus): string {
  switch (post) {
    case "rejected":
      return "That can't go on the wall.";
    case "rate_limited":
      return "That's enough for today.";
    case "already_signed":
      return "One post per person!";
    case "failed":
      return "It didn't post. Try again.";
    default:
      return "";
  }
}
