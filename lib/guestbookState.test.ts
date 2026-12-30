import { describe, expect, it } from "vitest";
import type { GuestbookAction, GuestbookState } from "@/types/guestbook";
import { BOTH_ENTRY, DRAWING_ENTRY, NOTE_ENTRY } from "./__fixtures__/guestbookEntries";
import { MAX_STROKES } from "./guestbookLimits";
import { INITIAL_GUESTBOOK_STATE, buildDraft, canPost, guestbookReducer, postMessage } from "./guestbookState";

function run(actions: GuestbookAction[], from: GuestbookState = INITIAL_GUESTBOOK_STATE): GuestbookState {
  return actions.reduce(guestbookReducer, from);
}

describe("loading", () => {
  it("starts loading, then ready or error, and retry goes back to loading", () => {
    expect(INITIAL_GUESTBOOK_STATE.load).toBe("loading");
    expect(run([{ type: "loaded", entries: [NOTE_ENTRY], total: 1 }])).toMatchObject({ load: "ready", entries: [NOTE_ENTRY] });
    const failed = run([{ type: "loadFailed" }]);
    expect(failed.load).toBe("error");
    expect(guestbookReducer(failed, { type: "retryLoad" }).load).toBe("loading");
  });
});

describe("sheet", () => {
  it("opens and closes", () => {
    expect(run([{ type: "openSheet" }]).sheetOpen).toBe(true);
    expect(run([{ type: "openSheet" }, { type: "closeSheet" }]).sheetOpen).toBe(false);
  });

  it("holds a note and a drawing at the same time", () => {
    const state = run([{ type: "setNote", note: "hello" }, { type: "beginStroke", x: 10, y: 10 }]);
    expect(state.note).toBe("hello");
    expect(state.strokes).toHaveLength(1);
  });

  it("clears the part that is still the one sent even if the other part changed", () => {
    const sent = run([{ type: "openSheet" }, { type: "setNote", note: "sent" }, { type: "postStarted" }]);
    const newerStrokes = { ...sent, strokes: [{ pen: "red" as const, size: 1 as const, points: [3, 3] }] };
    const done = guestbookReducer(newerStrokes, { type: "postResolved", result: { status: "posted", entry: NOTE_ENTRY } });
    expect(done).toMatchObject({ note: "" });
    expect(done.strokes).toHaveLength(1);
  });
});

describe("drawing", () => {
  it("begins strokes in the chosen pen and extends the last one", () => {
    const state = run([
      { type: "setPen", pen: "red" },
      { type: "beginStroke", x: 10, y: 10 },
      { type: "extendStroke", x: 100, y: 100 },
      { type: "beginStroke", x: 500, y: 500 },
    ]);
    expect(state.strokes).toEqual([
      { pen: "red", size: 1, points: [10, 10, 100, 100] },
      { pen: "red", size: 1, points: [500, 500] },
    ]);
  });

  it("ignores an extend with no stroke and a begin past the stroke cap", () => {
    expect(run([{ type: "extendStroke", x: 1, y: 1 }]).strokes).toEqual([]);
    const full = { ...INITIAL_GUESTBOOK_STATE, strokes: Array.from({ length: MAX_STROKES }, () => ({ pen: "black" as const, size: 1 as const, points: [1, 1] })) };
    expect(guestbookReducer(full, { type: "beginStroke", x: 9, y: 9 })).toBe(full);
  });

  it("undoes the last stroke and clears all", () => {
    const two = run([{ type: "beginStroke", x: 1, y: 1 }, { type: "beginStroke", x: 50, y: 50 }]);
    expect(guestbookReducer(two, { type: "undoStroke" }).strokes).toHaveLength(1);
    expect(guestbookReducer(two, { type: "clearStrokes" }).strokes).toEqual([]);
  });

  it("changing the pen does not touch drawn strokes", () => {
    const state = run([{ type: "beginStroke", x: 1, y: 1 }, { type: "setPen", pen: "blue" }]);
    expect(state.strokes[0]?.pen).toBe("black");
  });
});

describe("size and the eraser", () => {
  it("starts on a thin black pen with the eraser off", () => {
    expect(INITIAL_GUESTBOOK_STATE).toMatchObject({ pen: "black", size: 1, eraser: false });
  });

  it("draws with the chosen size", () => {
    const state = run([{ type: "setSize", size: 3 }, { type: "beginStroke", x: 10, y: 10 }]);
    expect(state.strokes[0]).toMatchObject({ pen: "black", size: 3 });
  });

  it("draws with the chosen colour, and keeps earlier strokes as they were drawn", () => {
    const state = run([{ type: "beginStroke", x: 1, y: 1 }, { type: "endStroke" }, { type: "setPen", pen: "purple" }, { type: "setSize", size: 2 }, { type: "beginStroke", x: 90, y: 90 }]);
    expect(state.strokes.map((s) => [s.pen, s.size])).toEqual([["black", 1], ["purple", 2]]);
  });

  it("draws eraser strokes, at the chosen size, while the eraser is on", () => {
    const state = run([{ type: "setSize", size: 2 }, { type: "setEraser", on: true }, { type: "beginStroke", x: 10, y: 10 }]);
    expect(state.eraser).toBe(true);
    expect(state.strokes[0]).toMatchObject({ pen: "eraser", size: 2 });
  });

  it("turns the eraser off when a colour is picked, and draws in that colour", () => {
    const state = run([{ type: "setEraser", on: true }, { type: "setPen", pen: "green" }, { type: "beginStroke", x: 10, y: 10 }]);
    expect(state.eraser).toBe(false);
    expect(state.strokes[0]?.pen).toBe("green");
  });

  it("keeps the colour while the eraser is on, so turning it off returns to it", () => {
    const state = run([{ type: "setPen", pen: "orange" }, { type: "setEraser", on: true }, { type: "setEraser", on: false }, { type: "beginStroke", x: 10, y: 10 }]);
    expect(state.strokes[0]?.pen).toBe("orange");
  });

  it("changes the size without touching drawn strokes", () => {
    const state = run([{ type: "beginStroke", x: 1, y: 1 }, { type: "setSize", size: 3 }]);
    expect(state.strokes[0]?.size).toBe(1);
  });

  it("undoes and clears eraser strokes like any other", () => {
    const state = run([{ type: "beginStroke", x: 1, y: 1 }, { type: "endStroke" }, { type: "setEraser", on: true }, { type: "beginStroke", x: 5, y: 5 }, { type: "endStroke" }]);
    expect(state.strokes.map((s) => s.pen)).toEqual(["black", "eraser"]);
    expect(guestbookReducer(state, { type: "undoStroke" }).strokes.map((s) => s.pen)).toEqual(["black"]);
    expect(guestbookReducer(state, { type: "clearStrokes" }).strokes).toEqual([]);
  });

  it("cannot post a drawing of eraser strokes alone, with or without a pending post", () => {
    const erased = run([{ type: "setEraser", on: true }, { type: "beginStroke", x: 5, y: 5 }, { type: "endStroke" }]);
    expect(erased.strokes).toHaveLength(1);
    expect(canPost(erased)).toBe(false);
    expect(buildDraft(erased)).toBeNull();
  });

  it("can post once there is ink among the eraser strokes", () => {
    const state = run([{ type: "setEraser", on: true }, { type: "beginStroke", x: 5, y: 5 }, { type: "endStroke" }, { type: "setPen", pen: "red" }, { type: "beginStroke", x: 50, y: 50 }, { type: "endStroke" }]);
    expect(canPost(state)).toBe(true);
    expect(buildDraft(state)?.strokes.map((s) => s.pen)).toEqual(["eraser", "red"]);
  });

  it("posts the note alone when the only strokes are eraser strokes", () => {
    const state = run([{ type: "setNote", note: "hi" }, { type: "setEraser", on: true }, { type: "beginStroke", x: 5, y: 5 }, { type: "endStroke" }]);
    expect(canPost(state)).toBe(true);
    expect(buildDraft(state)).toEqual({ name: "Anonymous", note: "hi", strokes: [] });
  });

  it("locks the tools while a post is pending", () => {
    const pending = run([{ type: "setNote", note: "hi" }, { type: "postStarted" }]);
    const after = run([{ type: "setSize", size: 3 }, { type: "setEraser", on: true }, { type: "setPen", pen: "red" }], pending);
    expect(after).toBe(pending);
  });
});

describe("posting", () => {
  const writing = run([{ type: "openSheet" }, { type: "setName", name: "Ada" }, { type: "setNote", note: "hi" }]);

  const drawn = run([{ type: "beginStroke", x: 5, y: 5 }, { type: "endStroke" }]);

  it("can post with a note alone, a drawing alone or both, and never with neither or while pending", () => {
    expect(canPost(INITIAL_GUESTBOOK_STATE)).toBe(false);
    expect(canPost(writing)).toBe(true);
    expect(canPost(drawn)).toBe(true);
    expect(canPost(run([{ type: "setNote", note: "hi" }], drawn))).toBe(true);
    expect(canPost(run([{ type: "postStarted" }], writing))).toBe(false);
    expect(canPost(run([{ type: "postStarted" }], drawn))).toBe(false);
  });

  it("cannot post a whitespace-only or invisible-only note, but can with a drawing beside it", () => {
    expect(canPost(run([{ type: "setNote", note: "  \n \u200B" }]))).toBe(false);
    expect(canPost(run([{ type: "setNote", note: "  \n " }], drawn))).toBe(true);
  });

  it("builds a normalised draft with a note alone", () => {
    expect(buildDraft(run([{ type: "setNote", note: "  hi " }, { type: "setName", name: " " }]))).toEqual({ name: "Anonymous", note: "hi", strokes: [] });
  });

  it("builds a draft with a drawing alone, an empty note", () => {
    expect(buildDraft(drawn)).toEqual({ name: "Anonymous", note: "", strokes: [{ pen: "black", size: 1, points: [5, 5] }] });
  });

  it("builds a draft with both, and sends a whitespace-only note beside a drawing as empty", () => {
    const both = run([{ type: "setNote", note: " hi " }, { type: "setName", name: "Ada" }], drawn);
    expect(buildDraft(both)).toEqual({ name: "Ada", note: "hi", strokes: [{ pen: "black", size: 1, points: [5, 5] }] });
    expect(buildDraft(run([{ type: "setNote", note: " \n " }], drawn))?.note).toBe("");
  });

  it("builds nothing with neither", () => {
    expect(buildDraft(INITIAL_GUESTBOOK_STATE)).toBeNull();
    expect(buildDraft(run([{ type: "setNote", note: "   " }]))).toBeNull();
  });

  it("goes pending", () => {
    expect(run([{ type: "postStarted" }], writing).post).toBe("pending");
  });

  it("on success clears both drafts, keeps the name, closes the sheet, puts the entry first", () => {
    const both = run([{ type: "beginStroke", x: 1, y: 1 }, { type: "endStroke" }], writing);
    const pending = run([{ type: "loaded", entries: [DRAWING_ENTRY], total: 1 }, { type: "postStarted" }], both);
    const done = guestbookReducer(pending, { type: "postResolved", result: { status: "posted", entry: BOTH_ENTRY } });
    expect(done).toMatchObject({ note: "", strokes: [], name: "Ada", sheetOpen: false, post: "idle", justPostedId: BOTH_ENTRY.id });
    expect(done.entries.map((e) => e.id)).toEqual([BOTH_ENTRY.id, DRAWING_ENTRY.id]);
  });

  it.each(["rejected", "rate_limited", "already_signed", "failed"] as const)("keeps the draft and the sheet on %s", (status) => {
    const state = run([{ type: "postStarted" }, { type: "postResolved", result: { status } }], writing);
    expect(state).toMatchObject({ post: status, note: "hi", sheetOpen: true });
  });

  it("clears the message when the draft changes, but not a pending post", () => {
    const failed = run([{ type: "postResolved", result: { status: "failed" } }], writing);
    for (const action of [
      { type: "setNote", note: "x" },
      { type: "setName", name: "x" },
    ] as const) {
      expect(guestbookReducer(failed, action).post).toBe("idle");
    }
    expect(guestbookReducer(run([{ type: "postStarted" }], writing), { type: "setNote", note: "yo" }).post).toBe("pending");
  });

  it("clears the message when strokes change", () => {
    const failed = run([{ type: "beginStroke", x: 1, y: 1 }, { type: "postResolved", result: { status: "rejected" } }]);
    expect(guestbookReducer(failed, { type: "undoStroke" }).post).toBe("idle");
  });

  it("already_signed clears when the draft changes, like any other message", () => {
    const signed = run([{ type: "postStarted" }, { type: "postResolved", result: { status: "already_signed" } }], writing);
    expect(signed.post).toBe("already_signed");
    expect(guestbookReducer(signed, { type: "setNote", note: "more" }).post).toBe("idle");
  });

  it("settle forgets the fresh entry", () => {
    const done = run([{ type: "postResolved", result: { status: "posted", entry: NOTE_ENTRY } }]);
    expect(guestbookReducer(done, { type: "settle" }).justPostedId).toBeNull();
  });
});

describe("postMessage", () => {
  it("has the four messages and is empty otherwise", () => {
    expect(postMessage("rejected")).toBe("That can't go on the wall.");
    expect(postMessage("rate_limited")).toBe("That's enough for today.");
    expect(postMessage("already_signed")).toBe("One post per person!");
    expect(postMessage("failed")).toBe("It didn't post. Try again.");
    expect(postMessage("idle")).toBe("");
    expect(postMessage("pending")).toBe("");
  });
});

describe("postMessage fits the sheet", () => {
  // The line is one 13px line, 276px wide, with no wrapping or clipping: at a generous 7.5px a character, 36 characters fit.
  it.each(["rejected", "rate_limited", "already_signed", "failed"] as const)("keeps the %s message short enough for one line", (status) => {
    const text = postMessage(status);
    expect(text).not.toBe("");
    expect(text.length * 7.5).toBeLessThanOrEqual(276);
    expect(text).not.toContain("\n");
  });
});

describe("a pending post locks the draft", () => {
  const drawing = run([{ type: "beginStroke", x: 1, y: 1 }, { type: "endStroke" }, { type: "setName", name: "Ada" }, { type: "setNote", note: "hi" }]);
  const pending = run([{ type: "openSheet" }, { type: "postStarted" }], drawing);

  it.each([
    { type: "setName", name: "x" },
    { type: "setNote", note: "x" },
    { type: "setPen", pen: "red" },
    { type: "beginStroke", x: 500, y: 500 },
    { type: "extendStroke", x: 600, y: 600 },
    { type: "undoStroke" },
    { type: "clearStrokes" },
  ] as const)("ignores %j", (action) => {
    expect(guestbookReducer(pending, action)).toBe(pending);
  });

  it("clears the posted drafts on success but not the name", () => {
    const done = guestbookReducer(pending, { type: "postResolved", result: { status: "posted", entry: DRAWING_ENTRY } });
    expect(done).toMatchObject({ strokes: [], note: "", name: "Ada", sheetOpen: false, inflight: null });
  });

  it("does not close a sheet that was closed and reopened since the post was sent", () => {
    const reopened = run([{ type: "closeSheet" }, { type: "openSheet" }], pending);
    expect(reopened.post).toBe("pending");
    const done = guestbookReducer(reopened, { type: "postResolved", result: { status: "posted", entry: DRAWING_ENTRY } });
    expect(done).toMatchObject({ sheetOpen: true, post: "idle", justPostedId: DRAWING_ENTRY.id });
    expect(done.entries[0]).toBe(DRAWING_ENTRY);
  });

  it("closes the sheet when it was closed but not reopened", () => {
    const closed = run([{ type: "closeSheet" }], pending);
    expect(guestbookReducer(closed, { type: "postResolved", result: { status: "posted", entry: DRAWING_ENTRY } }).sheetOpen).toBe(false);
  });

  it("keeps a draft that is no longer the one that was sent", () => {
    const writing = run([{ type: "openSheet" }, { type: "setNote", note: "sent" }, { type: "postStarted" }]);
    const newer = { ...writing, note: "newer" };
    expect(guestbookReducer(newer, { type: "postResolved", result: { status: "posted", entry: NOTE_ENTRY } }).note).toBe("newer");
    const newerStrokes = { ...writing, strokes: [{ pen: "red" as const, size: 1 as const, points: [3, 3] }] };
    expect(guestbookReducer(newerStrokes, { type: "postResolved", result: { status: "posted", entry: DRAWING_ENTRY } }).strokes).toHaveLength(1);
  });

  it("unlocks again once the post fails", () => {
    const failed = guestbookReducer(pending, { type: "postResolved", result: { status: "failed" } });
    expect(guestbookReducer(failed, { type: "setNote", note: "retry" }).note).toBe("retry");
  });
});

describe("the drawing flag", () => {
  const full = { ...INITIAL_GUESTBOOK_STATE, strokes: Array.from({ length: MAX_STROKES }, () => ({ pen: "black" as const, size: 1 as const, points: [1, 1] })) };

  it("is set by a begin that adds a stroke and cleared by endStroke", () => {
    const started = run([{ type: "beginStroke", x: 10, y: 10 }]);
    expect(started.drawing).toBe(true);
    expect(guestbookReducer(started, { type: "endStroke" }).drawing).toBe(false);
  });

  it("is not set when the stroke cap ignores the begin, and extend then changes nothing", () => {
    const state = run([{ type: "beginStroke", x: 9, y: 9 }, { type: "extendStroke", x: 400, y: 400 }], full);
    expect(state).toBe(full);
    expect(state.strokes[MAX_STROKES - 1]?.points).toEqual([1, 1]);
  });

  it("makes extend a no-op after the pointer ended", () => {
    const ended = run([{ type: "beginStroke", x: 10, y: 10 }, { type: "endStroke" }]);
    expect(guestbookReducer(ended, { type: "extendStroke", x: 300, y: 300 })).toBe(ended);
  });

  it("is cleared by undo, clear and closing the sheet", () => {
    const started = run([{ type: "openSheet" }, { type: "beginStroke", x: 10, y: 10 }]);
    expect(guestbookReducer(started, { type: "undoStroke" }).drawing).toBe(false);
    expect(guestbookReducer(started, { type: "clearStrokes" }).drawing).toBe(false);
    expect(guestbookReducer(started, { type: "closeSheet" }).drawing).toBe(false);
  });
});

describe("loaded", () => {
  it("keeps an entry posted before the list arrived, on top", () => {
    const posted = run([{ type: "postResolved", result: { status: "posted", entry: NOTE_ENTRY } }]);
    const loaded = guestbookReducer(posted, { type: "loaded", entries: [DRAWING_ENTRY], total: 1 });
    expect(loaded.entries.map((e) => e.id)).toEqual([NOTE_ENTRY.id, DRAWING_ENTRY.id]);
  });

  it("does not duplicate an entry the list already has", () => {
    const posted = run([{ type: "postResolved", result: { status: "posted", entry: NOTE_ENTRY } }]);
    const loaded = guestbookReducer(posted, { type: "loaded", entries: [NOTE_ENTRY, DRAWING_ENTRY], total: 2 });
    expect(loaded.entries.map((e) => e.id)).toEqual([NOTE_ENTRY.id, DRAWING_ENTRY.id]);
  });
});

describe("total", () => {
  it("starts at zero and takes the server's count, which can exceed the entries loaded", () => {
    expect(INITIAL_GUESTBOOK_STATE.total).toBe(0);
    expect(run([{ type: "loaded", entries: [NOTE_ENTRY], total: 250 }])).toMatchObject({ total: 250, entries: [NOTE_ENTRY] });
  });

  it("goes up by one for a successful post and not for a failed one", () => {
    const loaded = run([{ type: "loaded", entries: [DRAWING_ENTRY], total: 250 }]);
    expect(guestbookReducer(loaded, { type: "postResolved", result: { status: "posted", entry: NOTE_ENTRY } }).total).toBe(251);
    expect(guestbookReducer(loaded, { type: "postResolved", result: { status: "failed" } }).total).toBe(250);
    expect(guestbookReducer(loaded, { type: "postResolved", result: { status: "already_signed" } }).total).toBe(250);
  });

  it("counts an entry posted before the list arrived once, and not when the list already has it", () => {
    const posted = run([{ type: "postResolved", result: { status: "posted", entry: NOTE_ENTRY } }]);
    expect(posted.total).toBe(1);
    expect(guestbookReducer(posted, { type: "loaded", entries: [DRAWING_ENTRY], total: 9 }).total).toBe(10);
    expect(guestbookReducer(posted, { type: "loaded", entries: [NOTE_ENTRY, DRAWING_ENTRY], total: 9 }).total).toBe(9);
  });
});

describe("closeSheet and messages", () => {
  it.each(["rejected", "rate_limited", "failed"] as const)("resets %s to idle so it does not greet the next open", (post) => {
    expect(guestbookReducer({ ...INITIAL_GUESTBOOK_STATE, sheetOpen: true, post }, { type: "closeSheet" }).post).toBe("idle");
  });

  it("leaves a pending post pending", () => {
    expect(guestbookReducer({ ...INITIAL_GUESTBOOK_STATE, sheetOpen: true, post: "pending" }, { type: "closeSheet" }).post).toBe("pending");
  });
});

describe("view", () => {
  const loaded = run([{ type: "loaded", entries: [NOTE_ENTRY, DRAWING_ENTRY], total: 2 }]);

  it("starts as the list and sets either view", () => {
    expect(INITIAL_GUESTBOOK_STATE).toMatchObject({ view: "list", focusedEntryId: null });
    expect(guestbookReducer(loaded, { type: "setView", view: "grid" }).view).toBe("grid");
    expect(run([{ type: "setView", view: "grid" }, { type: "setView", view: "list" }], loaded).view).toBe("list");
  });

  it("survives closing the sheet and settling (closing the app)", () => {
    const state = run([{ type: "setView", view: "grid" }, { type: "openSheet" }, { type: "closeSheet" }, { type: "settle" }], loaded);
    expect(state.view).toBe("grid");
  });

  it("does not replay the fresh entry when the view changes", () => {
    const fresh = run([{ type: "postResolved", result: { status: "posted", entry: NOTE_ENTRY } }]);
    expect(guestbookReducer(fresh, { type: "setView", view: "grid" }).justPostedId).toBeNull();
  });

  it("a post made from the grid switches to the list and marks the entry fresh", () => {
    const grid = run([{ type: "setView", view: "grid" }, { type: "setNote", note: "hi" }, { type: "postStarted" }], loaded);
    const done = guestbookReducer(grid, { type: "postResolved", result: { status: "posted", entry: NOTE_ENTRY } });
    expect(done).toMatchObject({ view: "list", justPostedId: NOTE_ENTRY.id });
  });

  it("a failed post from the grid stays in the grid", () => {
    const grid = run([{ type: "setView", view: "grid" }, { type: "setNote", note: "hi" }, { type: "postStarted" }], loaded);
    expect(guestbookReducer(grid, { type: "postResolved", result: { status: "failed" } }).view).toBe("grid");
  });
});

describe("focusEntry", () => {
  const grid = run([{ type: "loaded", entries: [NOTE_ENTRY, DRAWING_ENTRY], total: 2 }, { type: "setView", view: "grid" }]);

  it("switches to the list and records the entry to focus", () => {
    expect(guestbookReducer(grid, { type: "focusEntry", id: DRAWING_ENTRY.id })).toMatchObject({ view: "list", focusedEntryId: DRAWING_ENTRY.id, justPostedId: null });
  });

  it("entryFocused clears it once applied, and does nothing when there is nothing to clear", () => {
    const focused = guestbookReducer(grid, { type: "focusEntry", id: "e1" });
    expect(guestbookReducer(focused, { type: "entryFocused" }).focusedEntryId).toBeNull();
    expect(guestbookReducer(grid, { type: "entryFocused" })).toBe(grid);
  });

  it("settle clears it too", () => {
    const focused = guestbookReducer(grid, { type: "focusEntry", id: "e1" });
    expect(guestbookReducer(focused, { type: "settle" })).toMatchObject({ focusedEntryId: null, view: "list" });
  });
});
