"use client";

import { useEffect, useRef, useState } from "react";
import { createPin, loadGoogleMaps, MAPS_LOAD_TIMEOUT_MS, onMapsAuthFailure } from "@/lib/googleMapsLoader";
import type { PinHandle } from "@/lib/googleMapsLoader";
import { createMapCanvasController } from "@/lib/mapCanvasController";
import type { AttachedMap, CanvasEnvironment, CanvasStatus, FailureReason, MapCanvasController } from "@/lib/mapCanvasController";
import { MAPS_SCREEN } from "@/lib/phoneLayout";
import { CANADA_BOUNDS, boundsFor, centerForOffset, placeA11yLabel, selectionZoom, steppedZoom, zoomFor } from "@/lib/placesView";
import type { GoogleMap, GoogleMapsApi } from "@/types/googleMaps";
import type { Place } from "@/types/places";
import { FitViewIcon, ZoomInIcon, ZoomOutIcon } from "./MapsIcons";
import styles from "./maps.module.css";
import "./mapPin.css";

export type { CanvasStatus, FailureReason };

interface MapCanvasProps {
  apiKey: string;
  mapId: string | undefined;
  /** The places that pass the filter. */
  places: readonly Place[];
  selectedId: string | null;
  /** True while the map is not showing (loading or failed): the region is then out of the tab order and the accessibility tree. */
  inert: boolean;
  onStatus: (status: CanvasStatus, reason?: FailureReason) => void;
  onSelect: (id: string) => void;
  onClearSelection: () => void;
}

interface MapSession {
  container: HTMLDivElement;
  map: GoogleMap;
  /** True once the map has gone idle: a later mount does not have to wait for an idle that already happened. */
  idled: boolean;
}

// One Map per page session: a `new Map()` is a billable load. The screen unmounts when it closes,
// so the Map's container is kept here and re-attached on the next open.
let session: MapSession | null = null;

const DEFAULT_CENTER = { lat: 43.6532, lng: -79.3832 };
const DEFAULT_ZOOM = 3;
const NO_PADDING = { top: 0, right: 0, bottom: 0, left: 0 };

function createSession(api: GoogleMapsApi, mapId: string | undefined): MapSession {
  const container = document.createElement("div");
  container.style.width = "100%";
  container.style.height = "100%";
  const map = new api.Map(container, {
    center: DEFAULT_CENTER,
    zoom: DEFAULT_ZOOM,
    ...(mapId ? { mapId } : {}),
    disableDefaultUI: true,
    // Our own buttons replace Google's zoom control: its buttons force a hand cursor that cannot be overridden.
    zoomControl: false,
    fullscreenControl: false,
    gestureHandling: "greedy",
    clickableIcons: false,
    // Google's default is a hand; on /phone the site's dot is the only pointer.
    draggableCursor: "none",
    draggingCursor: "none",
  });
  const created: MapSession = { container, map, idled: false };
  // Never removed: it records the first idle even if no screen is open to hear it.
  map.addListener("idle", () => {
    created.idled = true;
  });
  return created;
}

function showSelection(map: GoogleMap, place: Place): void {
  const zoom = selectionZoom(place.precision, map.getZoom());
  map.setZoom(zoom);
  map.setCenter(centerForOffset(place, zoom, MAPS_SCREEN.selectionOffset));
}

function showOverview(map: GoogleMap, places: readonly Place[]): void {
  const [only, ...rest] = places;
  if (only && rest.length === 0) {
    map.setZoom(zoomFor(only.precision));
    map.setCenter({ lat: only.lat, lng: only.lng });
    return;
  }
  map.fitBounds(boundsFor(places), MAPS_SCREEN.fitPadding);
}

function attachSession(api: GoogleMapsApi, mapId: string | undefined, host: HTMLElement): AttachedMap {
  session ??= createSession(api, mapId);
  const { container, map, idled } = session;
  host.appendChild(container);
  return { map, ready: idled, detach: () => container.remove() };
}

function browserEnvironment(apiKey: string, mapId: string | undefined, host: HTMLElement): CanvasEnvironment {
  return {
    apiKey,
    timeoutMs: MAPS_LOAD_TIMEOUT_MS,
    loadApi: () => loadGoogleMaps(apiKey),
    onAuthFailure: onMapsAuthFailure,
    attach: (api) => attachSession(api, mapId, host),
    setTimer: (callback, ms) => window.setTimeout(callback, ms),
    clearTimer: (handle) => window.clearTimeout(handle),
    logError: (message) => console.error(message),
  };
}

/**
 * The only component that touches the Google API. Rendered only when a key exists and the screen
 * is open, so a plain /phone visit makes no Google request. The load/attach/ready logic lives in
 * lib/mapCanvasController.ts; this only wires it to React and draws pins. Retry remounts this
 * component (a new `key`), which starts a fresh controller.
 */
export function MapCanvas({ apiKey, mapId, places, selectedId, inert, onStatus, onSelect, onClearSelection }: MapCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [attached, setAttached] = useState<{ api: GoogleMapsApi; map: GoogleMap } | null>(null);
  const controllerRef = useRef<MapCanvasController | null>(null);
  const pinsRef = useRef<Map<string, PinHandle>>(new Map());
  const latest = useRef({ onStatus, onSelect, onClearSelection });

  useEffect(() => {
    latest.current = { onStatus, onSelect, onClearSelection };
  });

  // 1. Load, attach and wait for the first idle. Cleanup stops the controller: no report after that.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const controller = createMapCanvasController(browserEnvironment(apiKey, mapId, host), {
      onStatus: (status, reason) => latest.current.onStatus(status, reason),
      onClearSelection: () => latest.current.onClearSelection(),
      onAttached: (api, map) => setAttached({ api, map }),
    });
    controllerRef.current = controller;
    controller.start();
    return () => {
      controller.stop();
      controllerRef.current = null;
    };
  }, [apiKey, mapId]);

  // 2. One pin per visible place.
  useEffect(() => {
    if (!attached) return;
    const { api, map } = attached;
    const pins = pinsRef.current;
    try {
      for (const place of places) {
        pins.set(
          place.id,
          createPin({
            api,
            map,
            place,
            title: placeA11yLabel(place),
            selected: false,
            document,
            onClick: () => latest.current.onSelect(place.id),
            onError: (error) => controllerRef.current?.fail(error),
          }),
        );
      }
    } catch (error: unknown) {
      controllerRef.current?.fail(error);
    }
    return () => {
      for (const pin of pins.values()) pin.remove();
      pins.clear();
    };
  }, [attached, places]);

  // 3. Mark the selected pin and move the camera: to the selection, or back to the overview.
  useEffect(() => {
    if (!attached) return;
    const { map } = attached;
    for (const [id, pin] of pinsRef.current) pin.setSelected(id === selectedId);
    const selected = places.find((place) => place.id === selectedId);
    try {
      if (selected) showSelection(map, selected);
      else showOverview(map, places);
    } catch (error: unknown) {
      controllerRef.current?.fail(error);
    }
  }, [attached, places, selectedId]);

  // The buttons only move the camera: the filter and any selection stay as they are.
  function moveCamera(move: (map: GoogleMap) => void): void {
    if (!attached) return;
    try {
      move(attached.map);
    } catch (error: unknown) {
      controllerRef.current?.fail(error);
    }
  }

  return (
    <div
      className={styles.mapRegion}
      role="region"
      aria-label="Map of places. The list has the same information."
      inert={inert}
      data-cursor-hover
      data-maps-canvas
    >
      <div ref={hostRef} className={styles.mapHost} />
      {attached ? (
        <div className={styles.mapControls}>
          <button type="button" className={styles.mapControl} aria-label="Reset map to Canada" onClick={() => moveCamera((map) => map.fitBounds(CANADA_BOUNDS, NO_PADDING))}>
            <FitViewIcon />
          </button>
          <div className={styles.zoomGroup} role="group" aria-label="Zoom">
            <button type="button" className={styles.mapControl} aria-label="Zoom in" onClick={() => moveCamera((map) => map.setZoom(steppedZoom(map.getZoom(), 1)))}>
              <ZoomInIcon />
            </button>
            <button type="button" className={styles.mapControl} aria-label="Zoom out" onClick={() => moveCamera((map) => map.setZoom(steppedZoom(map.getZoom(), -1)))}>
              <ZoomOutIcon />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
