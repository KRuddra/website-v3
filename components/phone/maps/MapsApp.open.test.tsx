import type * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { MapsApp } from "./MapsApp";

vi.mock("next/font/google", () => ({
  Roboto: () => ({ className: "roboto", variable: "roboto-variable", style: { fontFamily: "Roboto" } }),
}));

// A static render never runs effects, so PhoneAppScreen stays in its "closed" phase and renders
// nothing. Starting that one state at "open" serialises the open dialog without a DOM.
vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof React>();
  return { ...actual, useState: (initial: unknown) => actual.useState(initial === "closed" ? "open" : initial) };
});

const KEY = "AIzaSy-test-key-do-not-leak";
const tagsOf = (html: string, name: string) => [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, "g"))].map((m) => m[0]);

describe("MapsApp (screen rendered open, with a key)", () => {
  const html = renderToStaticMarkup(<MapsApp mapsApiKey={KEY} mapId="MAPID123" />);

  it("renders the dialog with its labels and the Maps screen", () => {
    expect(html).toContain("data-maps-screen");
    expect(html).toContain("Maps, where Ruddra has been");
    expect(html).toContain("Close Maps");
  });

  it("shows the loading panel while the map has not reported ready", () => {
    expect(html).toContain("Loading map");
    expect(html).not.toContain("Sketch map");
  });

  it("renders the map region, labelled, and no Google script or key in the server markup", () => {
    expect(html).toContain('aria-label="Map of places. The list has the same information."');
    expect(html).not.toContain("<script");
    expect(html).not.toMatch(/googleapis/i);
    // Finding: the key is a prop to client components but is not serialised into the HTML by
    // renderToStaticMarkup. (In a real Next render it does reach the browser inside the RSC payload,
    // which is intended: the key is public by design and is used by the client loader.)
    expect(html).not.toContain(KEY);
    expect(html).not.toContain("MAPID123");
  });

  it("renders the pill that closes the app", () => {
    expect(tagsOf(html, "button").some((b) => b.includes("back to Home Screen"))).toBe(true);
  });
});

describe("MapsApp (screen rendered open, without a key)", () => {
  const html = renderToStaticMarkup(<MapsApp mapsApiKey={undefined} mapId={undefined} />);

  it("shows the sketch-map panel instead of a loading panel or Google map", () => {
    expect(html).toContain('role="img"');
    expect(html).toContain("Sketch map, positions approximate");
    expect(html).not.toContain("Loading map");
    expect(html).not.toContain('role="region"');
  });

  it("does not mention keys, env vars or settings to visitors", () => {
    const text = html.replace(/<[^>]+>/g, " ");
    expect(text).not.toMatch(/api key|NEXT_PUBLIC|env|configur|settings/i);
  });
});
