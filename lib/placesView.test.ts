import { describe, expect, it } from "vitest";
import { PLACES } from "@/lib/places";
import {
  INITIAL_MAPS_VIEW,
  announcementFor,
  focusAfterRetry,
  mapStatusAnnouncement,
  boundsFor,
  categoryCounts,
  categoryLabel,
  centerForOffset,
  countLabel,
  steppedZoom,
  CANADA_BOUNDS,
  placeKindLabel,
  filterLabel,
  filterPlaces,
  hasDetails,
  mapsViewReducer,
  placeA11yLabel,
  placeFacts,
  projectToUnit,
  reduceMapsView,
  scrollTopToReveal,
  selectionZoom,
  sheetTitle,
  zoomFor,
} from "@/lib/placesView";
import type { MapsViewState, Place } from "@/types/places";

function p(overrides: Partial<Place>): Place {
  return { id: "x", name: "X", category: "coop", city: "City", lat: 0, lng: 0, role: "Engineer", period: "2024", precision: "city", ...overrides };
}

const A = p({ id: "a", name: "Alpha", category: "coop", city: "Vancouver, BC", lat: 49, lng: -123, period: "Winter 2025" });
const B = p({ id: "b", name: "Beta", category: "school", lat: 43, lng: -80 });
const C = p({ id: "c", name: "Gamma", category: "living", lat: 40, lng: -74 });
const D = p({ id: "d", name: "Delta", category: "coop", lat: 25, lng: -80 });
const LIST = [A, B, C, D];

describe("labels", () => {
  it("labels filters and categories", () => {
    expect(filterLabel("all")).toBe("All");
    expect(filterLabel("coop")).toBe("Co-op");
    expect(categoryLabel("school")).toBe("School");
    expect(categoryLabel("living")).toBe("Living");
    expect(sheetTitle("all")).toBe("Where I've been");
    expect(sheetTitle("coop")).toBe("Co-op places");
  });

  it("pluralises counts", () => {
    expect([0, 1, 2, 8].map(countLabel)).toEqual(["0 places", "1 place", "2 places", "8 places"]);
  });

  it("builds the pin title / live-region label", () => {
    expect(placeA11yLabel(A)).toBe("Alpha, Engineer, Vancouver, BC, Winter 2025");
  });

  it("leaves out the dates when there are none, and the city when the role already says it", () => {
    expect(placeA11yLabel({ ...A, period: undefined })).toBe("Alpha, Engineer, Vancouver, BC");
    expect(placeA11yLabel({ ...A, role: A.city, period: undefined })).toBe("Alpha, Vancouver, BC");
  });
});

describe("placeFacts and hasDetails", () => {
  it("joins the city and the period", () => {
    expect(placeFacts(A)).toBe("Vancouver, BC · Winter 2025");
  });

  it("is just the city when there is no period", () => {
    expect(placeFacts(p({ city: "Vancouver, BC", period: undefined }))).toBe("Vancouver, BC");
  });

  it("is null when the city is already the role line", () => {
    expect(placeFacts(p({ city: "Vancouver, BC", role: "Vancouver, BC", period: undefined }))).toBeNull();
    expect(placeFacts(PLACES.find((x) => x.id === "living-vaughan")!)).toBeNull();
  });

  it("has details when there are facts or a detail line, and not for Home", () => {
    expect(hasDetails(A)).toBe(true);
    const home = PLACES.find((x) => x.id === "living-vaughan")!;
    expect(hasDetails(home)).toBe(false);
    expect(hasDetails({ ...home, detail: "Something" })).toBe(true);
    expect(PLACES.filter((x) => !hasDetails(x)).map((x) => x.id)).toEqual(["living-vaughan"]);
  });
});

describe("filterPlaces and categoryCounts", () => {
  it("returns everything for all and keeps order", () => {
    expect(filterPlaces(LIST, "all")).toEqual(LIST);
  });

  it("keeps only the category, in order", () => {
    expect(filterPlaces(LIST, "coop").map((x) => x.id)).toEqual(["a", "d"]);
    expect(filterPlaces(LIST, "living").map((x) => x.id)).toEqual(["c"]);
  });

  it("returns an empty list for an empty category or empty input", () => {
    expect(filterPlaces([A, D], "school")).toEqual([]);
    expect(filterPlaces([], "all")).toEqual([]);
  });

  it("counts per category with zeros present", () => {
    expect(categoryCounts(LIST)).toEqual({ coop: 2, school: 1, living: 1 });
    expect(categoryCounts([])).toEqual({ coop: 0, school: 0, living: 0 });
  });

  it("counts the real seed so every chip leads somewhere", () => {
    const counts = categoryCounts(PLACES);
    expect(counts.coop + counts.school + counts.living).toBe(PLACES.length);
    expect(Object.values(counts).every((n) => n > 0)).toBe(true);
  });
});

describe("boundsFor", () => {
  it("covers many places exactly", () => {
    expect(boundsFor(LIST)).toEqual({ south: 25, north: 49, west: -123, east: -74 });
  });

  it("is order independent", () => {
    expect(boundsFor([...LIST].reverse())).toEqual(boundsFor(LIST));
  });

  it("pads a single place into a box centred on it", () => {
    const b = boundsFor([A]);
    expect(b.north).toBeGreaterThan(b.south);
    expect(b.east).toBeGreaterThan(b.west);
    expect((b.north + b.south) / 2).toBeCloseTo(A.lat);
    expect((b.east + b.west) / 2).toBeCloseTo(A.lng);
  });

  it("shows the whole world for no places", () => {
    const b = boundsFor([]);
    expect(b.south).toBeLessThan(0);
    expect(b.north).toBeGreaterThan(0);
    expect(b.west).toBeLessThan(0);
    expect(b.east).toBeGreaterThan(0);
  });

  // Two places at one point (the seed has several in one city) would give a zero-size box, which
  // map.fitBounds would zoom into as far as it can go.
  it("pads a box that collapses to one point because several places share it", () => {
    const b = boundsFor([p({ id: "1", lat: 43.6532, lng: -79.3832 }), p({ id: "2", lat: 43.6532, lng: -79.3832 })]);
    expect(b.north).toBeGreaterThan(b.south);
    expect(b.east).toBeGreaterThan(b.west);
  });
});

describe("zoom rules", () => {
  it("zooms tighter for more exact places", () => {
    expect(zoomFor("city")).toBeLessThan(zoomFor("campus"));
    expect(zoomFor("campus")).toBeLessThan(zoomFor("office"));
  });

  it("uses the target when the current zoom is unknown", () => {
    expect(selectionZoom("campus", undefined)).toBe(zoomFor("campus"));
    expect(selectionZoom("campus", Number.NaN)).toBe(zoomFor("campus"));
  });

  it("zooms in from a far view but never out of a closer one", () => {
    expect(selectionZoom("city", 3)).toBe(zoomFor("city"));
    expect(selectionZoom("city", 17)).toBe(17);
    expect(selectionZoom("city", zoomFor("city"))).toBe(zoomFor("city"));
  });
});

// Independent forward Web Mercator (pixel y of a latitude), to check the inverse used by the code.
function mercatorY(lat: number, zoom: number): number {
  const s = Math.sin((lat * Math.PI) / 180);
  return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 256 * 2 ** zoom;
}

describe("centerForOffset (Web Mercator)", () => {
  it("returns the place itself for a zero offset", () => {
    for (const lat of [-80, -33.5, 0, 43.6532, 84]) {
      const c = centerForOffset(p({ lat, lng: 12.5 }), 7, 0);
      expect(c.lat).toBeCloseTo(lat, 9);
      expect(c.lng).toBe(12.5);
    }
  });

  it("matches the hand-computed value: equator, zoom 0, 64px is a quarter of the 256px world", () => {
    // y = 128 - 64 = 64 -> lat = atan(sinh(pi/2)) = 66.5131 degrees
    expect(centerForOffset(p({ lat: 0 }), 0, 64).lat).toBeCloseTo(66.5131, 3);
  });

  it("is symmetric about the equator", () => {
    const up = centerForOffset(p({ lat: 0 }), 5, 70).lat;
    const down = centerForOffset(p({ lat: 0 }), 5, -70).lat;
    expect(up).toBeCloseTo(-down, 9);
    expect(up).toBeGreaterThan(0);
  });

  it("puts the centre north of the place for a positive offset, so the pin shows below the middle", () => {
    const place = p({ lat: 43.6532 });
    expect(centerForOffset(place, 9, 45).lat).toBeGreaterThan(place.lat);
    expect(centerForOffset(place, 9, -45).lat).toBeLessThan(place.lat);
  });

  it("round-trips: the place sits exactly `offset` px below the centre", () => {
    for (const [lat, zoom, offset] of [[43.6532, 9, 45], [-33.87, 14, 45], [0, 3, 45], [70, 4, 120]] as const) {
      const c = centerForOffset(p({ lat }), zoom, offset);
      expect(mercatorY(lat, zoom) - mercatorY(c.lat, zoom)).toBeCloseTo(offset, 6);
    }
  });

  it("moves fewer degrees per pixel at high latitude than at the equator", () => {
    const eq = centerForOffset(p({ lat: 0 }), 6, 45).lat - 0;
    const high = centerForOffset(p({ lat: 75 }), 6, 45).lat - 75;
    expect(high).toBeGreaterThan(0);
    expect(high).toBeLessThan(eq);
  });

  it("clamps the centre to 85 degrees instead of running off the map", () => {
    expect(centerForOffset(p({ lat: 84 }), 2, 10_000).lat).toBe(85);
    expect(centerForOffset(p({ lat: -84 }), 2, -10_000).lat).toBe(-85);
    expect(centerForOffset(p({ lat: 89.9 }), 4, 0).lat).toBe(85);
  });

  it("never changes the longitude", () => {
    expect(centerForOffset(p({ lat: 10, lng: -179.9 }), 4, 45).lng).toBe(-179.9);
  });
});

describe("projectToUnit", () => {
  const bounds = { south: 0, north: 10, west: 0, east: 20 };

  it("maps the corners: west/north is (0,0), east/south is (1,1)", () => {
    const pts = projectToUnit([p({ id: "nw", lat: 10, lng: 0 }), p({ id: "se", lat: 0, lng: 20 })], bounds);
    expect(pts).toEqual([
      { id: "nw", x: 0, y: 0 },
      { id: "se", x: 1, y: 1 },
    ]);
  });

  it("maps the middle to 0.5 and keeps input order", () => {
    const pts = projectToUnit([p({ id: "m", lat: 5, lng: 10 }), p({ id: "q", lat: 7.5, lng: 5 })], bounds);
    expect(pts.map((q) => q.id)).toEqual(["m", "q"]);
    expect(pts[0]).toEqual({ id: "m", x: 0.5, y: 0.5 });
    expect(pts[1]).toEqual({ id: "q", x: 0.25, y: 0.25 });
  });

  it("centres on a zero span instead of dividing by zero", () => {
    const pts = projectToUnit([p({ id: "a", lat: 3, lng: 4 })], { south: 3, north: 3, west: 4, east: 4 });
    expect(pts[0]).toEqual({ id: "a", x: 0.5, y: 0.5 });
  });

  it("returns nothing for no places and stays inside 0..1 for places in their own bounds", () => {
    expect(projectToUnit([], bounds)).toEqual([]);
    for (const pt of projectToUnit(PLACES, boundsFor(PLACES))) {
      expect(pt.x).toBeGreaterThanOrEqual(0);
      expect(pt.x).toBeLessThanOrEqual(1);
      expect(pt.y).toBeGreaterThanOrEqual(0);
      expect(pt.y).toBeLessThanOrEqual(1);
    }
  });
});

describe("scrollTopToReveal", () => {
  it("keeps the scroll position when the row is fully visible", () => {
    expect(scrollTopToReveal(100, 200, 120, 72)).toBe(100);
    expect(scrollTopToReveal(100, 200, 100, 72)).toBe(100);
    expect(scrollTopToReveal(100, 200, 228, 72)).toBe(100); // bottom edge exactly at the view's
  });

  it("scrolls up so a row above the view starts at the top", () => {
    expect(scrollTopToReveal(300, 200, 144, 72)).toBe(144);
  });

  it("scrolls down just enough for a row below the view", () => {
    expect(scrollTopToReveal(0, 200, 216, 72)).toBe(88);
  });

  it("scrolls by one pixel when only one pixel is hidden", () => {
    expect(scrollTopToReveal(0, 200, 129, 72)).toBe(1);
  });
});

describe("mapsViewReducer", () => {
  const start: MapsViewState = INITIAL_MAPS_VIEW;
  const r = (state: MapsViewState, action: Parameters<typeof reduceMapsView>[1]) => reduceMapsView(state, action, LIST);

  it("starts on all with nothing selected and nothing to announce", () => {
    expect(start).toEqual({ filter: "all", selectedId: null, event: "none" });
  });

  it("selects a visible place", () => {
    expect(r(start, { type: "select", id: "a" })).toEqual({ filter: "all", selectedId: "a", event: "select" });
  });

  it("toggling the selected place clears it", () => {
    const selected = r(start, { type: "toggleSelect", id: "a" });
    expect(selected.selectedId).toBe("a");
    expect(r(selected, { type: "toggleSelect", id: "a" })).toEqual({ filter: "all", selectedId: null, event: "clear" });
  });

  it("toggling another place moves the selection", () => {
    const next = r(r(start, { type: "select", id: "a" }), { type: "toggleSelect", id: "b" });
    expect(next.selectedId).toBe("b");
  });

  it("ignores an unknown id and an id hidden by the filter", () => {
    expect(r(start, { type: "select", id: "nope" })).toBe(start);
    const living = r(start, { type: "setFilter", filter: "living" });
    expect(r(living, { type: "select", id: "a" })).toBe(living);
    expect(r(living, { type: "toggleSelect", id: "a" })).toBe(living);
  });

  it("selecting the already selected place is a no-op (same state object)", () => {
    const sel = r(start, { type: "select", id: "a" });
    expect(r(sel, { type: "select", id: "a" })).toBe(sel);
  });

  it("clearing with nothing selected is a no-op", () => {
    expect(r(start, { type: "clearSelection" })).toBe(start);
  });

  it("changing the filter clears a selection that is no longer visible", () => {
    const sel = r(start, { type: "select", id: "a" });
    expect(r(sel, { type: "setFilter", filter: "school" })).toEqual({ filter: "school", selectedId: null, event: "filter" });
  });

  it("changing the filter keeps a selection that is still visible, and announces only the filter", () => {
    const sel = r(start, { type: "select", id: "a" });
    expect(r(sel, { type: "setFilter", filter: "coop" })).toEqual({ filter: "coop", selectedId: "a", event: "filter" });
  });

  it("pressing the current filter again is a no-op", () => {
    expect(r(start, { type: "setFilter", filter: "all" })).toBe(start);
  });

  it("acknowledge forgets the announcement but keeps filter and selection", () => {
    const sel = r(start, { type: "select", id: "a" });
    expect(r(sel, { type: "acknowledge" })).toEqual({ filter: "all", selectedId: "a", event: "none" });
    expect(r(start, { type: "acknowledge" })).toBe(start);
  });

  it("does not mutate the previous state", () => {
    const frozen = Object.freeze({ ...start });
    expect(() => r(frozen, { type: "select", id: "a" })).not.toThrow();
    expect(frozen).toEqual(start);
  });

  it("the exported reducer works on the real seed data", () => {
    const first = PLACES[0]!;
    expect(mapsViewReducer(start, { type: "select", id: first.id }).selectedId).toBe(first.id);
  });
});

describe("announcementFor", () => {
  const say = (state: MapsViewState, ready = false) => announcementFor(state, LIST, ready);

  it("is silent when nothing changed", () => {
    expect(say(INITIAL_MAPS_VIEW)).toBe("");
  });

  it("announces filter changes with singular, plural and zero wording", () => {
    expect(say({ filter: "all", selectedId: null, event: "filter" })).toBe("Showing 4 places.");
    expect(say({ filter: "coop", selectedId: null, event: "filter" })).toBe("Showing 2 co-op places.");
    expect(say({ filter: "school", selectedId: null, event: "filter" })).toBe("Showing 1 school place.");
    expect(announcementFor({ filter: "living", selectedId: null, event: "filter" }, [A], false)).toBe("No living places.");
    expect(announcementFor({ filter: "all", selectedId: null, event: "filter" }, [A], false)).toBe("Showing 1 place.");
  });

  it("announces a selection, adding the map note only when the map is ready", () => {
    const state: MapsViewState = { filter: "all", selectedId: "a", event: "select" };
    expect(say(state, false)).toBe("Selected Alpha, Engineer, Vancouver, BC, Winter 2025.");
    expect(say(state, true)).toBe("Selected Alpha, Engineer, Vancouver, BC, Winter 2025. Map moved to it.");
  });

  it("says nothing for a selection that no longer exists", () => {
    expect(say({ filter: "all", selectedId: "gone", event: "select" })).toBe("");
    expect(say({ filter: "all", selectedId: null, event: "select" })).toBe("");
  });

  it("announces a cleared selection", () => {
    expect(say({ filter: "all", selectedId: null, event: "clear" })).toBe("Selection cleared.");
  });

  it("a filter change that dropped the selection gives one message, not two", () => {
    const sel = reduceMapsView(reduceMapsView(INITIAL_MAPS_VIEW, { type: "select", id: "a" }, LIST), { type: "setFilter", filter: "school" }, LIST);
    expect(say(sel)).toBe("Showing 1 school place.");
  });
});

describe("map status announcements", () => {
  const say = (state: MapsViewState, status: "none" | "loading" | "ready" | "failed") => announcementFor(state, LIST, false, status);

  it("says loading and failure messages when nothing else was just done", () => {
    expect(say(INITIAL_MAPS_VIEW, "loading")).toBe("Loading map.");
    expect(say(INITIAL_MAPS_VIEW, "failed")).toBe("Couldn't load the map. The list below still works.");
  });

  it("is silent when the map is ready, or there is no map", () => {
    expect(say(INITIAL_MAPS_VIEW, "ready")).toBe("");
    expect(say(INITIAL_MAPS_VIEW, "none")).toBe("");
    expect(mapStatusAnnouncement("none")).toBe("");
  });

  it("lets what the person just did win over the map status", () => {
    expect(say({ filter: "coop", selectedId: null, event: "filter" }, "failed")).toBe("Showing 2 co-op places.");
  });

  it("never mentions keys or technical causes", () => {
    expect(mapStatusAnnouncement("failed")).not.toMatch(/key|auth|timeout|script|error/i);
  });
});

describe("focusAfterRetry", () => {
  it("does nothing unless a Retry press is waiting to be resolved", () => {
    expect(focusAfterRetry("ready", false)).toBe("none");
    expect(focusAfterRetry("failed", false)).toBe("none");
  });

  it("keeps focus on the panel while loading or after another failure", () => {
    expect(focusAfterRetry("loading", true)).toBe("panel");
    expect(focusAfterRetry("failed", true)).toBe("panel");
  });

  it("moves focus to the Back pill once the map is ready", () => {
    expect(focusAfterRetry("ready", true)).toBe("back");
  });
});

describe("placeKindLabel", () => {
  it("uses the category's name when the place has no role label", () => {
    expect(placeKindLabel({ category: "coop" })).toBe(categoryLabel("coop"));
  });

  it("uses the place's own role label when it has one, in the row and the accessible name", () => {
    expect(placeKindLabel({ category: "coop", roleLabel: "Co-founder" })).toBe("Co-founder");
    const atelier = PLACES.find((place) => place.id === "atelier");
    expect(atelier && placeA11yLabel(atelier)).toContain("Atelier, Co-founder, Miami Beach, FL");
  });
});

describe("CANADA_BOUNDS", () => {
  it("is a real box that spans the country coast to coast", () => {
    expect(CANADA_BOUNDS.north).toBeGreaterThan(CANADA_BOUNDS.south);
    expect(CANADA_BOUNDS.east).toBeGreaterThan(CANADA_BOUNDS.west);
    const inside = (lat: number, lng: number) =>
      lat > CANADA_BOUNDS.south && lat < CANADA_BOUNDS.north && lng > CANADA_BOUNDS.west && lng < CANADA_BOUNDS.east;
    expect(inside(49.2827, -123.1207)).toBe(true); // Vancouver
    expect(inside(43.6532, -79.3832)).toBe(true); // Toronto
    expect(inside(47.5615, -52.7126)).toBe(true); // St. John's
  });

  it("holds every Canadian place on the map", () => {
    const canadian = PLACES.filter((place) => /, (ON|BC)$/.test(place.city));
    expect(canadian.length).toBeGreaterThan(0);
    for (const place of canadian) {
      expect(place.lat).toBeGreaterThan(CANADA_BOUNDS.south);
      expect(place.lng).toBeGreaterThan(CANADA_BOUNDS.west);
      expect(place.lng).toBeLessThan(CANADA_BOUNDS.east);
    }
  });
});

describe("steppedZoom", () => {
  it("moves one level in or out", () => {
    expect(steppedZoom(5, 1)).toBe(6);
    expect(steppedZoom(5, -1)).toBe(4);
  });

  it("stays inside the range the map can show", () => {
    expect(steppedZoom(1, -1)).toBe(1);
    expect(steppedZoom(20, 1)).toBe(20);
  });

  it("copes with an unknown or fractional zoom", () => {
    expect(steppedZoom(undefined, 1)).toBe(2);
    expect(steppedZoom(Number.NaN, -1)).toBe(1);
    expect(steppedZoom(4.6, 1)).toBe(6);
  });
});
