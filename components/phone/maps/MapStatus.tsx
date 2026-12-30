import type { CSSProperties, RefObject } from "react";
import { MAPS_SCREEN, SCREEN } from "@/lib/phoneLayout";
import { boundsFor, projectToUnit } from "@/lib/placesView";
import type { Place } from "@/types/places";
import { MapFoldIcon } from "./MapsIcons";
import { PlacePin } from "./PlacePin";
import styles from "./maps.module.css";

export type MapPanelState = "loading" | "failed" | "notConfigured";

interface MapStatusProps {
  state: MapPanelState;
  /** The places that pass the filter: the sketch map draws these. */
  places: readonly Place[];
  selectedId: string | null;
  panelRef: RefObject<HTMLDivElement | null>;
  /** False for a permanent failure (a rejected key): the same card, without a button that cannot help. */
  canRetry: boolean;
  onRetry: () => void;
}

function SketchPins({ places, selectedId }: { places: readonly Place[]; selectedId: string | null }) {
  const { sketchPadding: pad, mapHeight } = MAPS_SCREEN;
  const width = SCREEN.width - pad.left - pad.right;
  const height = mapHeight - pad.top - pad.bottom;
  const points = projectToUnit(places, boundsFor(places));
  return (
    <>
      {points.map((point) => {
        const place = places.find((candidate) => candidate.id === point.id);
        if (!place) return null;
        const style: CSSProperties = { left: pad.left + point.x * width, top: pad.top + point.y * height };
        const selected = place.id === selectedId;
        return (
          <span key={place.id} className={styles.sketchPin} style={style} data-selected={selected}>
            <PlacePin place={place} selected={selected} />
          </span>
        );
      })}
    </>
  );
}

/**
 * Covers the map area while the Google map is not showing: loading, no key, or load failure.
 * The live region on the screen announces the loading and failure messages; the panels are not live regions.
 * Everything sits above the attribution band; no text mentions keys or settings.
 */
export function MapStatus({ state, places, selectedId, panelRef, canRetry, onRetry }: MapStatusProps) {
  if (state === "notConfigured") {
    return (
      <div
        ref={panelRef}
        className={styles.panel}
        role="img"
        aria-label={`Sketch map of ${places.length} ${places.length === 1 ? "place" : "places"}. The list has the same information.`}
      >
        <SketchPins places={places} selectedId={selectedId} />
        <span className={styles.caption}>Sketch map, positions approximate</span>
      </div>
    );
  }
  if (state === "failed") {
    return (
      <div ref={panelRef} className={styles.panel} tabIndex={-1} role="group" aria-label="Map unavailable">
        <div className={styles.failCard}>
          <span className={styles.failIcon} aria-hidden="true">
            <MapFoldIcon />
          </span>
          <p className={styles.failTitle}>Couldn&apos;t load the map</p>
          <p className={styles.failBody}>The list below still works.</p>
          {canRetry ? (
            <button type="button" className={styles.retry} aria-label="Retry loading the map" onClick={onRetry}>
              Retry
            </button>
          ) : null}
        </div>
      </div>
    );
  }
  return (
    <div ref={panelRef} className={styles.panel} tabIndex={-1} role="group" aria-label="Loading map">
      <div className={styles.loading}>
        <span className={styles.spinner} aria-hidden="true" />
        <p className={styles.loadingText}>Loading map</p>
      </div>
    </div>
  );
}
