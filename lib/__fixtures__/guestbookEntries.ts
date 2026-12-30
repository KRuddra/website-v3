import type { GuestbookEntry, Stroke } from "@/types/guestbook";

/** Test support only: nothing in the app imports it. */
export const FIXTURE_NOW = new Date(2026, 10, 20, 12, 0, 0);

export const FIXTURE_STROKES: Stroke[] = [
  { pen: "black", size: 1, points: [100, 100, 300, 200, 500, 150] },
  { pen: "blue", size: 1, points: [200, 400] },
  { pen: "red", size: 1, points: [600, 600, 700, 650, 800, 600] },
];

export const NOTE_ENTRY: GuestbookEntry = {
  id: "e2",
  number: 2,
  name: "Ada",
  createdAt: new Date(2026, 10, 19, 9, 0, 0).toISOString(),
  note: "Nice site\nsecond line",
  strokes: null,
};

export const DRAWING_ENTRY: GuestbookEntry = {
  id: "e1",
  number: 1,
  name: "Grace",
  createdAt: new Date(2026, 10, 1, 9, 0, 0).toISOString(),
  note: null,
  strokes: FIXTURE_STROKES,
};

export const SCRIPT_ENTRY: GuestbookEntry = {
  id: "e3",
  number: 3,
  name: "<b>Eve</b>",
  createdAt: new Date(2026, 10, 20, 8, 0, 0).toISOString(),
  note: '<script>alert("x")</script>',
  strokes: null,
};

export const BOTH_ENTRY: GuestbookEntry = {
  id: "e4",
  number: 4,
  name: "Linus",
  createdAt: new Date(2026, 10, 20, 10, 0, 0).toISOString(),
  note: "A cat, drawn badly",
  strokes: FIXTURE_STROKES,
};
