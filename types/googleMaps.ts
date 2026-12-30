/**
 * The few members of the Google Maps JavaScript API this site uses, declared by hand so no
 * @types package is needed. Only components/phone/maps/MapCanvas.tsx and lib/googleMapsLoader.ts
 * touch these. Keep in step with https://developers.google.com/maps/documentation/javascript/reference
 */
import type { GeoBounds } from "./places";

export interface LatLngLiteral {
  lat: number;
  lng: number;
}

export interface MapPadding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface MapOptions {
  center: LatLngLiteral;
  zoom: number;
  mapId?: string;
  disableDefaultUI?: boolean;
  zoomControl?: boolean;
  fullscreenControl?: boolean;
  gestureHandling?: "greedy" | "cooperative" | "none" | "auto";
  clickableIcons?: boolean;
  /** CSS cursor over the map when it can be dragged, and while dragging. "none" leaves only the site's dot. */
  draggableCursor?: string;
  draggingCursor?: string;
}

export interface MapsEventListener {
  remove(): void;
}

export interface GoogleMap {
  fitBounds(bounds: GeoBounds, padding?: MapPadding): void;
  setCenter(center: LatLngLiteral): void;
  setZoom(zoom: number): void;
  getZoom(): number | undefined;
  addListener(eventName: string, handler: () => void): MapsEventListener;
}

/** A point in the overlay's pixel space (the map's moving "div" layer). */
export interface DivPixel {
  readonly x: number;
  readonly y: number;
}

export interface MapProjection {
  fromLatLngToDivPixel(latLng: GoogleLatLng): DivPixel | null;
}

/** The map's layers an overlay can draw into. Only the one that receives pointer events is used. */
export interface MapPanes {
  overlayMouseTarget: HTMLElement;
}

/** Opaque: only ever created by `new api.LatLng` and handed back to the projection. */
export interface GoogleLatLng {
  lat(): number;
  lng(): number;
}

/** The members of `google.maps.OverlayView` that a subclass uses. A subclass supplies onAdd, draw and onRemove. */
export interface OverlayViewInstance {
  setMap(map: GoogleMap | null): void;
  getPanes(): MapPanes | null;
  getProjection(): MapProjection | null | undefined;
}

export interface OverlayViewConstructor {
  new (): OverlayViewInstance;
  /** Stops click and tap on the element from reaching the map, so the map's own "click" does not fire. */
  preventMapHitsFrom(element: Element): void;
}

/** What `loadGoogleMaps` resolves to: just the constructors the app needs. */
export interface GoogleMapsApi {
  Map: new (element: HTMLElement, options: MapOptions) => GoogleMap;
  OverlayView: OverlayViewConstructor;
  LatLng: new (lat: number, lng: number) => GoogleLatLng;
}

export type MapsLibraryName = "maps" | "core";
