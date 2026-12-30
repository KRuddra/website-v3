/** Which page of the Notes app is showing, and which note the detail page is for. */
export interface NotesNavState {
  view: "list" | "detail";
  slug: string | null;
}

export type NotesNavAction = { type: "open"; slug: string } | { type: "back" } | { type: "reset" };

export const NOTES_NAV_INITIAL: NotesNavState = { view: "list", slug: null };

export function notesNavReducer(state: NotesNavState, action: NotesNavAction): NotesNavState {
  switch (action.type) {
    case "open":
      return { view: "detail", slug: action.slug };
    case "back":
      return state.view === "detail" ? NOTES_NAV_INITIAL : state;
    case "reset":
      return state.view === "list" ? state : NOTES_NAV_INITIAL;
  }
}

/** What Back or Escape does: the detail returns to the list, the list closes Notes. */
export function backTarget(state: NotesNavState): "list" | "close" {
  return state.view === "detail" ? "list" : "close";
}
