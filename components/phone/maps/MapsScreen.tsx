"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Dispatch, RefObject } from "react";
import { announcementFor, filterPlaces, focusAfterRetry } from "@/lib/placesView";
import type { FailureReason } from "@/lib/mapCanvasController";
import { PLACES } from "@/lib/places";
import type { MapsViewAction, MapsViewState } from "@/types/places";
import { CategoryChips } from "./CategoryChips";
import { MapCanvas } from "./MapCanvas";
import type { CanvasStatus } from "./MapCanvas";
import { MapStatus } from "./MapStatus";
import { MapsTopPill } from "./MapsTopPill";
import { PlaceList } from "./PlaceList";
import styles from "./maps.module.css";

interface MapsScreenProps {
  view: MapsViewState;
  dispatch: Dispatch<MapsViewAction>;
  /** Undefined means no key: the sketch map and list are shown and Google is never contacted. */
  mapsApiKey: string | undefined;
  mapId: string | undefined;
  backRef: RefObject<HTMLButtonElement | null>;
  onBack: () => void;
}

/**
 * The map (top 374px), the back button and chips over it, and the sheet (bottom 276px) beside it.
 * The sheet starts where the map ends, so nothing of ours can cover Google's logo and terms.
 */
export function MapsScreen({ view, dispatch, mapsApiKey, mapId, backRef, onBack }: MapsScreenProps) {
  const [status, setStatus] = useState<CanvasStatus>("loading");
  const [failureReason, setFailureReason] = useState<FailureReason | null>(null);
  const [attempt, setAttempt] = useState(0);
  // Set when Retry is pressed: the button is about to unmount with focus on it.
  const restoreFocus = useRef(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const places = useMemo(() => filterPlaces(PLACES, view.filter), [view.filter]);
  const hasKey = mapsApiKey !== undefined;
  const mapReady = hasKey && status === "ready";

  // After Retry the button unmounts: keep focus on the panel while loading or failed, and move it
  // to the Back button once the map shows, so it is never left on an element that no longer exists.
  useEffect(() => {
    if (!hasKey || attempt === 0) return;
    const target = focusAfterRetry(status, restoreFocus.current);
    if (target === "panel") panelRef.current?.focus({ preventScroll: true });
    if (target === "back") backRef.current?.focus({ preventScroll: true });
    if (status !== "loading") restoreFocus.current = false;
  }, [status, attempt, hasKey, backRef]);

  function handleStatus(next: CanvasStatus, reason?: FailureReason): void {
    setStatus(next);
    setFailureReason(next === "failed" ? (reason ?? "unexpected") : null);
  }

  function retry(): void {
    restoreFocus.current = true;
    handleStatus("loading");
    setAttempt((value) => value + 1);
  }

  function panelState() {
    if (!hasKey) return "notConfigured" as const;
    if (status === "failed") return "failed" as const;
    return status === "loading" ? ("loading" as const) : null;
  }
  const panel = panelState();

  return (
    <div className={styles.screen}>
      <div className={styles.scrim} aria-hidden="true" />
      <MapsTopPill backRef={backRef} onBack={onBack} />
      <CategoryChips filter={view.filter} onChange={(filter) => dispatch({ type: "setFilter", filter })} />
      {panel ? <MapStatus state={panel} places={places} selectedId={view.selectedId} panelRef={panelRef} canRetry={failureReason !== "auth"} onRetry={retry} /> : null}
      <PlaceList
        filter={view.filter}
        places={places}
        selectedId={view.selectedId}
        onToggle={(id) => dispatch({ type: "toggleSelect", id })}
        onShowAll={() => dispatch({ type: "setFilter", filter: "all" })}
      />
      <div className={styles.visuallyHidden} role="status" aria-live="polite" aria-atomic="true">
        {announcementFor(view, PLACES, mapReady, hasKey ? status : "none")}
      </div>
      {hasKey ? (
        <MapCanvas
          key={attempt}
          apiKey={mapsApiKey}
          mapId={mapId}
          places={places}
          selectedId={view.selectedId}
          inert={status !== "ready"}
          onStatus={handleStatus}
          onSelect={(id) => dispatch({ type: "select", id })}
          onClearSelection={() => dispatch({ type: "clearSelection" })}
        />
      ) : null}
    </div>
  );
}
