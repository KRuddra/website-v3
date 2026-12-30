import type { GuestbookAction } from "@/types/guestbook";

type Dispatch = (action: GuestbookAction) => void;

/** Closing the app also closes the sheet, so the next open does not start with the sheet already up. */
export function closeSafari(dispatch: Dispatch, closeScreen: () => void): void {
  dispatch({ type: "closeSheet" });
  dispatch({ type: "settle" });
  closeScreen();
}

/** Escape closes the sign sheet first; true when it did, so the shell leaves the app open. */
export function escapeSheet(sheetOpen: boolean, dispatch: Dispatch): boolean {
  if (!sheetOpen) return false;
  dispatch({ type: "closeSheet" });
  return true;
}
