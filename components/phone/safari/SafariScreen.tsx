import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { CSSProperties, RefObject, UIEvent } from "react";
import { SAFARI_SCREEN } from "@/lib/phoneLayout";
import type { GuestbookView } from "@/types/guestbook";
import type { Guestbook } from "./useGuestbook";
import { GuestbookErrorBoundary } from "./GuestbookErrorBoundary";
import { GuestbookWall } from "./GuestbookWall";
import { SafariBar } from "./SafariBar";
import { SignSheet } from "./SignSheet";
import { WallBar } from "./WallBar";
import styles from "./safari.module.css";

interface SafariScreenProps {
  guestbook: Guestbook;
  backRef: RefObject<HTMLButtonElement | null>;
  onBack: () => void;
}

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

let clientNow: Date | null = null;

function subscribeNever(): () => void {
  return () => undefined;
}

/** Read once per page load: the clock does not tick, which is fine for "3 days ago". */
function readClientNow(): Date {
  clientNow ??= new Date();
  return clientNow;
}

function readServerNow(): null {
  return null;
}

/** The visitor's clock, null on the server and in the first hydrated paint so both match. */
function useNowAfterMount(): Date | null {
  return useSyncExternalStore(subscribeNever, readClientNow, readServerNow);
}

const SCREEN_VARS = {
  "--gb-bar-h": `${SAFARI_SCREEN.barHeight}px`,
  "--gb-bar-pad": `${SAFARI_SCREEN.barBottomPad}px`,
  "--gb-sheet-h": `${SAFARI_SCREEN.sheetHeight}px`,
} as CSSProperties;

function postedAnnouncement(guestbook: Guestbook): string {
  const { entries, justPostedId } = guestbook.state;
  const entry = entries.find((e) => e.id === justPostedId);
  return entry ? `Posted. Your entry is No. ${entry.number}.` : "";
}

/** Status strip, the page (title, Sign button, wall), the Safari bar and the sign sheet. */
export function SafariScreen({ guestbook, backRef, onBack }: SafariScreenProps) {
  const { state, dispatch, reload } = guestbook;
  const [ruled, setRuled] = useState(false);
  const now = useNowAfterMount();
  const pageRef = useRef<HTMLDivElement>(null);
  const signRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const showBar = state.load === "ready" && state.entries.length > 0;

  // Stable, so the memoised wall and bar are not re-rendered by drawing in the pad.
  const selectView = useCallback(
    (view: GuestbookView): void => {
      dispatch({ type: "setView", view });
      // An instant jump: switching views is not an animation.
      pageRef.current?.scrollTo({ top: 0, behavior: "auto" });
    },
    [dispatch],
  );
  const pickEntry = useCallback((id: string): void => dispatch({ type: "focusEntry", id }), [dispatch]);
  const entryFocused = useCallback((): void => dispatch({ type: "entryFocused" }), [dispatch]);

  // Return focus to the Sign button when the sheet closes (not on the first render).
  useEffect(() => {
    if (wasOpen.current && !state.sheetOpen) signRef.current?.focus({ preventScroll: true });
    wasOpen.current = state.sheetOpen;
  }, [state.sheetOpen]);

  // A new entry goes at the top: show it.
  useEffect(() => {
    if (state.justPostedId === null) return;
    pageRef.current?.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }, [state.justPostedId]);

  function onScroll(event: UIEvent<HTMLDivElement>): void {
    setRuled(event.currentTarget.scrollTop > 0);
  }

  return (
    <div className={styles.screen} style={SCREEN_VARS}>
      <div className={styles.statusStrip} data-ruled={ruled} aria-hidden="true" />
      <div ref={pageRef} className={styles.page} inert={state.sheetOpen} onScroll={onScroll}>
        <header className={styles.header}>
          <h1 className={styles.title}>Guestbook</h1>
        </header>
        <button ref={signRef} type="button" className={styles.signButton} onClick={() => dispatch({ type: "openSheet" })}>
          Sign the guestbook
        </button>
        {showBar ? <WallBar count={state.total} view={state.view} onView={selectView} /> : null}
        <div className={styles.wallArea} data-bar={showBar ? "" : undefined}>
          <GuestbookErrorBoundary onRetry={reload}>
            <GuestbookWall
              load={state.load}
              entries={state.entries}
              view={state.view}
              justPostedId={state.justPostedId}
              focusedEntryId={state.focusedEntryId}
              now={now}
              onRetry={reload}
              onPick={pickEntry}
              onFocused={entryFocused}
            />
          </GuestbookErrorBoundary>
        </div>
      </div>
      <div className={styles.barWrap} inert={state.sheetOpen}>
        <SafariBar backRef={backRef} onBack={onBack} />
      </div>
      <p className={styles.srOnly} role="status">
        {postedAnnouncement(guestbook)}
      </p>
      <SignSheet state={state} dispatch={dispatch} onPost={guestbook.submit} />
    </div>
  );
}
