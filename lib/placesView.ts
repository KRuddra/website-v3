import { PLACES } from "@/lib/places";
import type {
  GeoBounds,
  MapsViewAction,
  MapsViewState,
  Place,
  PlaceCategory,
  PlaceFilter,
  PlacePrecision,
} from "@/types/places";

const CATEGORY_LABELS: Record<PlaceCategory, string> = { coop: "Co-op", school: "School", living: "Living" };

export const FILTER_OPTIONS: readonly PlaceFilter[] = ["all", "coop", "school", "living"];

export const INITIAL_MAPS_VIEW: MapsViewState = { filter: "all", selectedId: null, event: "none" };

/** Zoom to use when a single place is shown, by how exact its coordinates are. */
const ZOOM_BY_PRECISION: Record<PlacePrecision, number> = { city: 9, campus: 14, office: 15 };

const WORLD_BOUNDS: GeoBounds = { south: -60, west: -170, north: 75, east: 170 };

/** Half-size in degrees of the box made around a lone place. */
const SINGLE_PLACE_PAD = 0.25;

/** Label of a category, or of a filter ("All"). */
export function filterLabel(filter: PlaceFilter): string {
  return filter === "all" ? "All" : CATEGORY_LABELS[filter];
}

export function categoryLabel(category: PlaceCategory): string {
  return CATEGORY_LABELS[category];
}

/** What a place's row calls it: its own role label when it has one, otherwise its category's name. */
export function placeKindLabel(place: Pick<Place, "category" | "roleLabel">): string {
  return place.roleLabel ?? categoryLabel(place.category);
}

export function filterPlaces(places: readonly Place[], filter: PlaceFilter): readonly Place[] {
  if (filter === "all") return places;
  return places.filter((place) => place.category === filter);
}

export function categoryCounts(places: readonly Place[]): Record<PlaceCategory, number> {
  const counts: Record<PlaceCategory, number> = { coop: 0, school: 0, living: 0 };
  for (const place of places) counts[place.category] += 1;
  return counts;
}

/**
 * "Amazon, Software Development Engineer, Vancouver, BC, May – Aug 2026": the pin's name and the
 * live-region text. It says what the open row shows, so the dates are heard when a place is selected.
 */
export function placeA11yLabel(place: Place): string {
  const parts = [place.name, place.role];
  if (place.city !== place.role) parts.push(place.city);
  if (place.period !== undefined) parts.push(place.period);
  return parts.join(", ");
}

/**
 * The first details line: "Vancouver, BC · May – Aug 2026", just the city when there is no period,
 * or null when the city is already the role line (Home), so it is not said twice.
 */
export function placeFacts(place: Place): string | null {
  if (place.period === undefined) return place.city === place.role ? null : place.city;
  return `${place.city} · ${place.period}`;
}

/** True when a row has something to open: facts or a detail line. */
export function hasDetails(place: Place): boolean {
  return placeFacts(place) !== null || (place.detail !== undefined && place.detail !== "");
}

/** "8 places" / "1 place" / "0 places". */
export function countLabel(count: number): string {
  return `${count} ${count === 1 ? "place" : "places"}`;
}

/** Heading of the sheet: the screen's own title with no filter, else "Co-op places", … */
export function sheetTitle(filter: PlaceFilter): string {
  if (filter === "all") return "Where I've been";
  return `${filterLabel(filter)} places`;
}

/** Bounds around the places: the whole world for none, a small box for one. */
export function boundsFor(places: readonly Place[]): GeoBounds {
  const [first, ...rest] = places;
  if (!first) return WORLD_BOUNDS;
  const bounds = { south: first.lat, west: first.lng, north: first.lat, east: first.lng };
  for (const place of rest) {
    bounds.south = Math.min(bounds.south, place.lat);
    bounds.north = Math.max(bounds.north, place.lat);
    bounds.west = Math.min(bounds.west, place.lng);
    bounds.east = Math.max(bounds.east, place.lng);
  }
  return padCollapsedAxes(bounds);
}

/** A box with no height or width (one place, or several at one point) would make fitBounds zoom all the way in. */
function padCollapsedAxes(bounds: GeoBounds): GeoBounds {
  const flatLat = bounds.north === bounds.south;
  const flatLng = bounds.east === bounds.west;
  return {
    south: flatLat ? bounds.south - SINGLE_PLACE_PAD : bounds.south,
    north: flatLat ? bounds.north + SINGLE_PLACE_PAD : bounds.north,
    west: flatLng ? bounds.west - SINGLE_PLACE_PAD : bounds.west,
    east: flatLng ? bounds.east + SINGLE_PLACE_PAD : bounds.east,
  };
}

export function zoomFor(precision: PlacePrecision): number {
  return ZOOM_BY_PRECISION[precision];
}

/** The zoom to use for a selected place: its target, but never zooming out of a closer view. */
export function selectionZoom(precision: PlacePrecision, currentZoom: number | undefined): number {
  const target = zoomFor(precision);
  if (currentZoom === undefined || !Number.isFinite(currentZoom)) return target;
  return Math.max(target, currentZoom);
}

const TILE_SIZE = 256;

function worldSize(zoom: number): number {
  return TILE_SIZE * 2 ** zoom;
}

function latToWorldY(lat: number, zoom: number): number {
  const sin = Math.sin((lat * Math.PI) / 180);
  return (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * worldSize(zoom);
}

function worldYToLat(y: number, zoom: number): number {
  const n = Math.PI - (2 * Math.PI * y) / worldSize(zoom);
  return (180 / Math.PI) * Math.atan(Math.sinh(n));
}

/**
 * The map centre that makes `place` appear `pixelsBelowCentre` px below the middle of the map,
 * so a selected pin sits in the middle of the band that is not covered by our pill and chips.
 * Web Mercator, which is what Google's maps use.
 */
export function centerForOffset(place: Place, zoom: number, pixelsBelowCentre: number): { lat: number; lng: number } {
  const y = latToWorldY(place.lat, zoom) - pixelsBelowCentre;
  const lat = Math.max(-85, Math.min(85, worldYToLat(y, zoom)));
  return { lat, lng: place.lng };
}

export interface UnitPoint {
  id: string;
  /** 0 is the west edge, 1 the east edge. */
  x: number;
  /** 0 is the north edge, 1 the south edge. */
  y: number;
}

function unit(value: number, min: number, max: number): number {
  const span = max - min;
  return span === 0 ? 0.5 : (value - min) / span;
}

/** Equirectangular position of each place inside `bounds`, for the sketch map. A zero span centres. */
export function projectToUnit(places: readonly Place[], bounds: GeoBounds): UnitPoint[] {
  return places.map((place) => ({
    id: place.id,
    x: unit(place.lng, bounds.west, bounds.east),
    y: 1 - unit(place.lat, bounds.south, bounds.north),
  }));
}

/** `scrollTop` that brings a row fully into view with the least movement, or the current one if it is. */
export function scrollTopToReveal(scrollTop: number, viewHeight: number, rowTop: number, rowHeight: number): number {
  if (rowTop < scrollTop) return rowTop;
  if (rowTop + rowHeight > scrollTop + viewHeight) return rowTop + rowHeight - viewHeight;
  return scrollTop;
}

function isVisible(selectedId: string | null, places: readonly Place[], filter: PlaceFilter): boolean {
  if (selectedId === null) return false;
  return filterPlaces(places, filter).some((place) => place.id === selectedId);
}

function withFilter(state: MapsViewState, filter: PlaceFilter, places: readonly Place[]): MapsViewState {
  if (filter === state.filter) return state;
  const selectedId = isVisible(state.selectedId, places, filter) ? state.selectedId : null;
  return { filter, selectedId, event: "filter" };
}

function withSelection(state: MapsViewState, id: string, places: readonly Place[]): MapsViewState {
  // An id that does not exist, or is hidden by the filter, is ignored rather than selected.
  if (!isVisible(id, places, state.filter)) return state;
  if (state.selectedId === id) return state;
  return { ...state, selectedId: id, event: "select" };
}

function withoutSelection(state: MapsViewState): MapsViewState {
  if (state.selectedId === null) return state;
  return { ...state, selectedId: null, event: "clear" };
}

/** Pure: `places` is a parameter so tests can use their own data. */
export function reduceMapsView(
  state: MapsViewState,
  action: MapsViewAction,
  places: readonly Place[],
): MapsViewState {
  switch (action.type) {
    case "setFilter":
      return withFilter(state, action.filter, places);
    case "select":
      return withSelection(state, action.id, places);
    case "toggleSelect":
      return state.selectedId === action.id ? withoutSelection(state) : withSelection(state, action.id, places);
    case "clearSelection":
      return withoutSelection(state);
    case "acknowledge":
      return state.event === "none" ? state : { ...state, event: "none" };
  }
}

export function mapsViewReducer(state: MapsViewState, action: MapsViewAction): MapsViewState {
  return reduceMapsView(state, action, PLACES);
}

function filterAnnouncement(filter: PlaceFilter, count: number): string {
  if (filter === "all") return `Showing ${countLabel(count)}.`;
  const label = filterLabel(filter).toLowerCase();
  if (count === 0) return `No ${label} places.`;
  return `Showing ${count} ${label} ${count === 1 ? "place" : "places"}.`;
}

/** What the map is doing, as far as the live region is concerned. "none": no Google map (no key). */
export type MapAnnounceStatus = "none" | "loading" | "ready" | "failed";

/** The sentence for a map that is loading or has failed; "" otherwise. */
export function mapStatusAnnouncement(status: MapAnnounceStatus): string {
  if (status === "loading") return "Loading map.";
  if (status === "failed") return "Couldn't load the map. The list below still works.";
  return "";
}

function viewAnnouncement(state: MapsViewState, places: readonly Place[], mapReady: boolean): string {
  switch (state.event) {
    case "none":
      return "";
    case "filter":
      return filterAnnouncement(state.filter, filterPlaces(places, state.filter).length);
    case "clear":
      return "Selection cleared.";
    case "select": {
      const place = places.find((candidate) => candidate.id === state.selectedId);
      if (!place) return "";
      return `Selected ${placeA11yLabel(place)}.${mapReady ? " Map moved to it." : ""}`;
    }
  }
}

/**
 * The one sentence the live region should say; "" when there is nothing new. What the person just
 * did (filter, select, clear) comes first; otherwise the map's loading or failure message.
 */
export function announcementFor(
  state: MapsViewState,
  places: readonly Place[],
  mapReady: boolean,
  mapStatus: MapAnnounceStatus = "none",
): string {
  return viewAnnouncement(state, places, mapReady) || mapStatusAnnouncement(mapStatus);
}

export type FocusTarget = "panel" | "back" | "none";

/**
 * Where focus goes after a Retry press. The pressed button is inside the panel, so the panel is
 * replaced (loading, then failure card or nothing) and focus would drop to the page body.
 */
export function focusAfterRetry(status: "loading" | "ready" | "failed", pendingRestore: boolean): FocusTarget {
  if (!pendingRestore) return "none";
  return status === "ready" ? "back" : "panel";
}

/**
 * Roughly mainland Canada, for the map's reset button. The far north is cut off at 70°N: on a
 * Mercator map it would otherwise take most of the height and push the cities off the bottom.
 */
export const CANADA_BOUNDS: GeoBounds = { south: 41.7, west: -141, north: 70, east: -52.6 };

const MIN_ZOOM = 1;
const MAX_ZOOM = 20;

/** The zoom one step in (+1) or out (-1) from the current one, kept inside what the map can show. */
export function steppedZoom(current: number | undefined, step: 1 | -1): number {
  const from = current !== undefined && Number.isFinite(current) ? Math.round(current) : MIN_ZOOM;
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, from + step));
}
