import { createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PIN_COLORS } from "@/lib/placePins";
import { PLACES } from "@/lib/places";
import { INITIAL_MAPS_VIEW, categoryCounts, countLabel, hasDetails, placeA11yLabel, placeFacts } from "@/lib/placesView";
import type { MapsViewState, Place } from "@/types/places";
import { MapStatus } from "./MapStatus";
import { MapsScreen } from "./MapsScreen";
import { PlaceList } from "./PlaceList";

vi.mock("next/font/google", () => ({
  Roboto: () => ({ className: "roboto", variable: "roboto-variable", style: { fontFamily: "Roboto" } }),
}));

const noop = () => undefined;
const KEY = "AIzaSy-test-key-do-not-leak";
const decode = (s: string) => s.replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"');
const textOf = (html: string) => decode(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
const tagsOf = (html: string, name: string) => [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, "g"))].map((m) => m[0]);

function screen(view: MapsViewState = INITIAL_MAPS_VIEW, mapsApiKey: string | undefined = undefined) {
  return renderToStaticMarkup(
    <MapsScreen view={view} dispatch={noop} mapsApiKey={mapsApiKey} mapId={undefined} backRef={createRef<HTMLButtonElement>()} onBack={noop} />,
  );
}

describe("MapsScreen without a key", () => {
  const html = screen();
  const text = textOf(html);

  it("shows the not-configured sketch panel, labelled with the count, and no loading or failure UI", () => {
    expect(html).toContain('role="img"');
    expect(decode(html)).toContain(`aria-label="Sketch map of ${PLACES.length} places. The list has the same information."`);
    expect(text).toContain("Sketch map, positions approximate");
    expect(text).not.toMatch(/Loading map|Couldn't load|Retry/);
  });

  it("lists every place with its name and role, and keeps its facts in the closed details", () => {
    for (const place of PLACES) {
      const row = html.match(new RegExp(`<button[^>]*data-place-id="${place.id}"[^>]*>[\\s\\S]*?</button>`));
      expect(row, place.id).not.toBeNull();
      const rowText = textOf(row![0]);
      expect(rowText).toContain(place.name);
      expect(rowText).toContain(place.role);
      // The facts line is drawn as two parts (city left, dates right) joined by a hidden comma.
      if (placeFacts(place) !== null) {
        expect(rowText).toContain(place.city);
        if (place.period !== undefined) expect(rowText).toContain(place.period);
      }
    }
  });

  it("renders one row button per place, as a real list", () => {
    expect(tagsOf(html, "button").filter((t) => t.includes("data-place-id"))).toHaveLength(PLACES.length);
    expect(html).toContain('<ul role="list"');
    expect(html.match(/<li>/g)).toHaveLength(PLACES.length);
  });

  it("renders four filter chips in a labelled group with exactly one pressed (All)", () => {
    expect(html).toMatch(/role="group"[^>]*aria-label="Filter places by category"|aria-label="Filter places by category"[^>]*role="group"/);
    const chips = tagsOf(html, "button").filter((t) => t.includes("aria-pressed") && !t.includes("data-place-id"));
    expect(chips).toHaveLength(4);
    expect(chips.filter((c) => c.includes('aria-pressed="true"'))).toHaveLength(1);
    const group = html.match(/<div[^>]*aria-label="Filter places by category"[^>]*>[\s\S]*?<\/div>/)![0];
    expect(textOf(group)).toBe("All Co-op School Living");
    expect(group).not.toContain("<svg");
    expect(group).toMatch(/<button[^>]*aria-pressed="true"[^>]*>All<\/button>/);
  });

  it("has a round back button with its accessible name, and no search-field pill", () => {
    expect(decode(html)).toMatch(/<button[^>]*aria-label="Where I've been, back to Home Screen"/);
    const back = decode(html).match(/<button[^>]*aria-label="Where I've been, back to Home Screen"[^>]*>[\s\S]*?<\/button>/)![0];
    expect(textOf(back)).toBe("");
    expect(back).toContain("<svg");
    expect(html).not.toMatch(/class="[^"]*pill/);
  });

  it("has an always-mounted polite, atomic live region that starts empty", () => {
    const live = html.match(/<div[^>]*role="status"[^>]*aria-live="polite"[^>]*aria-atomic="true"[^>]*>([\s\S]*?)<\/div>/);
    expect(live).not.toBeNull();
    expect(live![1]).toBe("");
  });

  it("shows the sheet heading and the count in the sheet header, with the heading as the section label", () => {
    expect(html).toMatch(/<header class="[^"]*sheetHeader[^"]*"><h2[^>]*>Where I&#x27;ve been<\/h2><span[^>]*>\d+ places<\/span><\/header>/);
    expect(html).toMatch(/<h2[^>]*>Where I&#x27;ve been<\/h2>/);
    expect(text).toContain(`${PLACES.length} places`);
    const id = html.match(/<h2[^>]*id="([^"]+)"/)?.[1];
    expect(html).toContain(`aria-labelledby="${id}"`);
  });

  it("never lets the word draft reach the markup", () => {
    expect(html).not.toMatch(/draft/i);
  });

  it("includes no Google map region, script or URL", () => {
    expect(html).not.toContain("Map of places.");
    expect(html).not.toContain("<script");
    expect(html).not.toMatch(/googleapis|gstatic/i);
  });

  it("draws one decorative sketch pin per place, hidden from assistive tech", () => {
    const pins = tagsOf(html, "span").filter((t) => t.includes('class="phone-map-pin"'));
    expect(pins).toHaveLength(PLACES.length);
    for (const pin of pins) expect(pin).toContain('aria-hidden="true"');
  });

  it("draws the same mark on a sketch pin as on its row: the logo, or the glyph on a filled coin", () => {
    for (const place of PLACES) {
      const pin = html.match(new RegExp(`<span class="phone-map-pin"[^>]*data-category="${place.category}"[^>]*data-logo="${place.logo !== undefined}"[\\s\\S]*?</span></span></span>`));
      expect(pin, place.id).not.toBeNull();
      if (place.logo) expect(html).toContain(`class="phone-map-pin__logo" src="${place.logo}" alt=""`);
    }
    expect(html.match(/class="phone-map-pin__logo"/g)).toHaveLength(PLACES.filter((p) => p.logo).length);
  });

  it("leads each row with a decorative tile: the logo image, or the category glyph when there is no logo", () => {
    for (const place of PLACES) {
      const row = html.match(new RegExp(`<button[^>]*data-place-id="${place.id}"[^>]*>[\\s\\S]*?</button>`))![0];
      const tile = row.match(/<span class="[^"]*tile[^"]*"[^>]*>[\s\S]*?<\/span>/)![0];
      expect(tile).toContain('aria-hidden="true"');
      if (place.logo) {
        expect(tile).toContain(`src="${place.logo}"`);
        expect(tile).toContain('alt=""');
        expect(tile).not.toContain("<svg");
      } else {
        expect(tile).toContain("<svg");
        expect(tile).not.toContain("<img");
        expect(tile).toContain(`background:${PIN_COLORS[place.category]}`);
      }
    }
  });

  it("shows name then role on each row, and the facts inside the closed details", () => {
    const row = html.match(/<button[^>]*data-place-id="amazon"[^>]*>[\s\S]*?<\/button>/)![0];
    expect(textOf(row).replace(/\s+/g, " ")).toBe("Amazon Software Development Engineer Vancouver, BC , May – Aug 2026");
    // The comma between city and dates is for the spoken name only.
    expect(row).toMatch(/<span class="[^"]*visuallyHidden[^"]*">, <\/span>/);
    expect(row).toMatch(/class="[^"]*details[^"]*" data-open="false"/);
  });

  it("draws a chevron on every row that has details, and none on the Home row", () => {
    for (const place of PLACES) {
      const row = html.match(new RegExp(`<button[^>]*data-place-id="${place.id}"[^>]*>[\\s\\S]*?</button>`))![0];
      expect(row.includes("chevron"), place.id).toBe(hasDetails(place));
      expect(row.includes("details"), place.id).toBe(hasDetails(place));
    }
    const home = html.match(/<button[^>]*data-place-id="living-vaughan"[^>]*>[\s\S]*?<\/button>/)![0];
    expect(textOf(home)).toBe("Home Vaughan, ON");
  });
});

describe("MapsScreen with a key", () => {
  const html = screen(INITIAL_MAPS_VIEW, KEY);

  it("shows the loading panel and mounts the labelled map region", () => {
    expect(textOf(html)).toContain("Loading map");
    expect(html).toContain('role="region"');
    expect(html).toContain("data-cursor-hover");
    expect(html).not.toContain("Sketch map");
  });

  it("does not put the key, a script tag or a Google URL in the server-rendered markup", () => {
    expect(html).not.toContain(KEY);
    expect(html).not.toContain("<script");
    expect(html).not.toMatch(/googleapis/i);
  });

  it("still lists every place while the map loads", () => {
    expect(tagsOf(html, "button").filter((t) => t.includes("data-place-id"))).toHaveLength(PLACES.length);
  });

  it("makes the map region inert while the map is loading, so Google's controls are out of the tab order", () => {
    const region = tagsOf(html, "div").find((tag) => tag.includes('role="region"'));
    expect(region).toMatch(/\binert(=""|\s|>)/);
  });

  it("speaks the loading message through the always-present live region", () => {
    const live = html.match(/<div[^>]*role="status"[^>]*>([\s\S]*?)<\/div>/);
    expect(live).not.toBeNull();
    expect(textOf(live![1]!)).toBe("Loading map.");
    expect(html.match(/role="status"/g)).toHaveLength(1);
  });

  it("renders the map region last in the DOM so it is last in the tab order", () => {
    expect(html.lastIndexOf('role="region"')).toBeGreaterThan(html.lastIndexOf("data-place-id"));
  });
});

describe("MapsScreen with a filter and selection", () => {
  it("lists only the filtered places, retitles the sheet and marks that chip pressed", () => {
    const html = screen({ filter: "school", selectedId: null, event: "none" });
    const school = PLACES.filter((p) => p.category === "school");
    expect(tagsOf(html, "button").filter((t) => t.includes("data-place-id"))).toHaveLength(school.length);
    expect(html).toMatch(/<h2[^>]*>School places<\/h2>/);
    expect(textOf(html)).toContain(countLabel(school.length));
    expect(html).toMatch(/<button[^>]*aria-pressed="true"[^>]*>School<\/button>/);
    expect(html).toMatch(/<button[^>]*aria-pressed="false"[^>]*>All<\/button>/);
    expect(html).not.toContain(`data-place-id="${PLACES.find((p) => p.category === "coop")!.id}"`);
  });

  it("marks only the selected row as pressed and opens its details", () => {
    const target = PLACES.find((p) => p.detail)!;
    const html = screen({ filter: "all", selectedId: target.id, event: "none" });
    const rows = tagsOf(html, "button").filter((t) => t.includes("data-place-id"));
    expect(rows.filter((r) => r.includes('aria-pressed="true"'))).toHaveLength(1);
    expect(rows.find((r) => r.includes('aria-pressed="true"'))).toContain(`data-place-id="${target.id}"`);
    expect(html.match(/data-open="true"/g)).toHaveLength(1);
  });

  it("speaks the last change in the live region", () => {
    const target = PLACES[0]!;
    const html = screen({ filter: "all", selectedId: target.id, event: "select" });
    expect(textOf(html)).toContain(`Selected ${placeA11yLabel(target)}.`);
    // With no key the map is never ready, so it must not claim the map moved.
    expect(textOf(html)).not.toContain("Map moved to it");
  });

  it("announces a filter change", () => {
    const html = screen({ filter: "coop", selectedId: null, event: "filter" });
    expect(textOf(html)).toContain(`Showing ${categoryCounts(PLACES).coop} co-op ${categoryCounts(PLACES).coop === 1 ? "place" : "places"}.`);
  });
});

describe("PlaceList empty state", () => {
  const html = renderToStaticMarkup(<PlaceList filter="school" places={[]} selectedId={null} onToggle={noop} onShowAll={noop} />);

  it("replaces the list with a message and a Show all places button", () => {
    expect(html).not.toContain("<ul");
    expect(textOf(html)).toContain("No school places yet");
    expect(textOf(html)).toContain("0 places");
    expect(html).toMatch(/<button[^>]*type="button"[^>]*>Show all places<\/button>/);
  });
});

describe("MapStatus", () => {
  const render = (state: "loading" | "failed" | "notConfigured", places: readonly Place[] = PLACES.slice(0, 2), canRetry = true) =>
    renderToStaticMarkup(
      <MapStatus state={state} places={places} selectedId={null} panelRef={createRef<HTMLDivElement>()} canRetry={canRetry} onRetry={noop} />,
    );

  it("failure card has a Retry button with a clear name, a named group and no technical detail", () => {
    const html = render("failed");
    expect(html).toMatch(/<button[^>]*type="button"[^>]*aria-label="Retry loading the map"[^>]*>Retry<\/button>/);
    expect(html).toContain('role="group"');
    expect(html).toContain('aria-label="Map unavailable"');
    expect(html).not.toContain('role="status"'); // the screen's live region speaks it, not a panel that mounts with its text
    expect(textOf(html)).toContain("Couldn't load the map");
    expect(textOf(html)).toContain("The list below still works.");
    expect(textOf(html)).not.toMatch(/key|auth|timeout|script|error/i);
    expect(html).toContain('tabindex="-1"'); // so focus can land here after Retry
  });

  it("failure card for a permanent (auth) failure has the same text and no button, and nothing about keys", () => {
    const html = render("failed", PLACES.slice(0, 2), false);
    expect(html).not.toContain("<button");
    expect(textOf(html)).toContain("Couldn't load the map");
    expect(textOf(html)).toContain("The list below still works.");
    expect(html).not.toMatch(/key|auth|retry/i);
  });

  it("loading panel is a named, focusable group with no buttons and no status role of its own", () => {
    const html = render("loading");
    expect(html).toMatch(/<div[^>]*role="group"[^>]*aria-label="Loading map"|<div[^>]*aria-label="Loading map"[^>]*role="group"/);
    expect(html).toContain('tabindex="-1"');
    expect(html).not.toContain('role="status"');
    expect(html).not.toContain("<button");
  });

  it("sketch panel is a single labelled image with singular and plural wording and no buttons", () => {
    expect(decode(render("notConfigured"))).toContain('aria-label="Sketch map of 2 places. The list has the same information."');
    expect(decode(render("notConfigured", PLACES.slice(0, 1)))).toContain('aria-label="Sketch map of 1 place. The list has the same information."');
    expect(render("notConfigured")).not.toContain("<button");
  });

  it("sketch panel with no places renders without pins or errors", () => {
    const html = render("notConfigured", []);
    expect(decode(html)).toContain("Sketch map of 0 places");
    expect(html).not.toContain("<svg");
  });

  it("sketch pins stay inside the map and clear of the attribution band", () => {
    const html = render("notConfigured", PLACES);
    const tops = [...html.matchAll(/class="[^"]*"[^>]*style="[^"]*top:([\d.]+)px/g)].map((m) => Number(m[1]));
    expect(tops).toHaveLength(PLACES.length);
    for (const top of tops) {
      expect(top).toBeGreaterThanOrEqual(116);
      expect(top).toBeLessThanOrEqual(374 - 56);
    }
  });
});
