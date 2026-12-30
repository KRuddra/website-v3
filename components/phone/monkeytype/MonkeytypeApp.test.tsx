import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { rawActivity, rawLastTest, rawProfile } from "@/lib/__fixtures__/monkeytypeUpstream";
import { MONKEYTYPE_PROFILE_URL } from "@/lib/monkeytype";
import {
  parseActivity,
  parseLastTest,
  parseLeaderboards,
  parsePersonalBests,
  parseProfile,
  parseStats,
} from "@/lib/monkeytypeApp";
import { MONKEYTYPE_SLOT_ID, getSlot } from "@/lib/phoneLayout";
import type { MonkeytypeAppData } from "@/types/monkeytypeApp";
import { MonkeytypeApp } from "./MonkeytypeApp";
import { MonkeytypeScreen } from "./MonkeytypeScreen";
import { MonkeytypeTopBar } from "./MonkeytypeTopBar";

// next/font is a build-time transform, so the loader is not callable under Vitest.
vi.mock("./monkeytypeFont", () => ({ monkeytypeFont: { variable: "font-roboto-mono-test" } }));

const NOW = Date.now();
type OkData = Extract<MonkeytypeAppData, { status: "ok" }>;

function okData(overrides: Partial<OkData> = {}): OkData {
  const profile = parseProfile(rawProfile(NOW), NOW);
  if (!profile) throw new Error("fixture profile did not parse");
  return {
    status: "ok",
    profile,
    stats: parseStats(rawProfile(NOW)),
    personalBests: parsePersonalBests(rawProfile(NOW), NOW),
    leaderboards: parseLeaderboards(rawProfile(NOW)),
    activity: parseActivity(rawActivity(NOW), NOW),
    lastTest: parseLastTest(rawLastTest(NOW), NOW),
    profileUrl: MONKEYTYPE_PROFILE_URL,
    ...overrides,
  };
}

const render = (data: MonkeytypeAppData): string =>
  renderToStaticMarkup(<MonkeytypeScreen data={data} nameRef={createRef<HTMLHeadingElement>()} />);

const textOf = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();

const anchors = (html: string) => [...html.matchAll(/<a\b[^>]*>/g)].map((m) => m[0]);

describe("MonkeytypeApp (closed)", () => {
  const app = { id: "monkeytype", name: "Monkeytype", icon: "/phone/monkeytype.png" };
  const html = renderToStaticMarkup(<MonkeytypeApp app={app} slot={getSlot(MONKEYTYPE_SLOT_ID)} data={okData()} />);

  it("shows a collapsed Open Monkeytype button", () => {
    expect(html).toMatch(/<button[^>]*aria-label="Open Monkeytype"/);
    expect(html).toMatch(/aria-expanded="false"/);
    expect(html).toMatch(/aria-haspopup="dialog"/);
  });

  it("renders no screen content until opened", () => {
    expect(html).not.toContain("Chrome0");
    expect(html).not.toContain("open in monkeytype");
    expect(html).not.toContain("all-time leaderboard");
    expect(html).not.toContain("Close Monkeytype");
    expect(html).not.toContain("19,867th");
  });

  it("renders the same closed icon when the data is unavailable", () => {
    const unavailable = renderToStaticMarkup(
      <MonkeytypeApp app={app} slot={getSlot(MONKEYTYPE_SLOT_ID)} data={{ status: "unavailable", reason: "upstream" }} />,
    );
    expect(unavailable).toMatch(/<button[^>]*aria-label="Open Monkeytype"/);
    expect(unavailable).not.toContain("stats unavailable");
  });
});

describe("MonkeytypeScreen with full data", () => {
  const html = render(okData());
  const text = textOf(html);

  it("shows the profile, level, join date, xp and streaks", () => {
    expect(html).toMatch(/<h1[^>]*>Chrome0<\/h1>/);
    expect(text).toContain("joined 28 Mar 2025");
    expect(text).toMatch(/lvl\s+101/);
    expect(text).toContain("648 / 5,000 xp");
    expect(text).toContain("1 day");
    expect(text).toContain("12 days");
  });

  it("exposes the xp bar as a labelled progressbar", () => {
    expect(html).toMatch(/role="progressbar"[^>]*aria-label="Experience towards level 102"/);
    expect(html).toMatch(/aria-valuenow="648"/);
    expect(html).toMatch(/aria-valuemax="5000"/);
    expect(html).toMatch(/aria-valuetext="648 \/ 5,000 xp"/);
  });

  it("shows headline stats", () => {
    expect(text).toContain("2,716");
    expect(text).toContain("753");
    expect(text).not.toContain("27.7%");
    expect(text).toContain("04:56:32");
  });

  it("puts the leaderboard above the personal bests", () => {
    expect(html.indexOf("all-time leaderboard")).toBeGreaterThan(-1);
    expect(html.indexOf("all-time leaderboard")).toBeLessThan(html.indexOf("15 seconds personal best"));
  });

  it("shows leaderboard ranks with the top percentage", () => {
    expect(text).toContain("19,867th");
    expect(text).toContain("top 3.64%");
    expect(html).toMatch(/<li[^>]*><span[^>]*>15 seconds: 19,867th, top 3.64%<\/span>/);
    expect(html).toMatch(/<li[^>]*><span[^>]*>60 seconds: 18,752nd, top 3.49%<\/span>/);
  });

  it("shows personal bests with spoken labels and a dash for the missing 120s best", () => {
    expect(html).toMatch(/<li[^>]*><span[^>]*>15 seconds personal best: 162 words per minute, 100 percent accuracy<\/span>/);
    expect(html).toMatch(/<li[^>]*><span[^>]*>10 words personal best: 204 words per minute, 100 percent accuracy<\/span>/);
    const cell120 = html.match(/<li[^>]*><span[^>]*>120 seconds: no personal best<\/span>.*?<\/li>/)?.[0];
    expect(cell120).toBeDefined();
    expect(textOf(cell120!)).toBe("120 seconds: no personal best 120s - -");
  });

  it("describes the heatmap with an accessible name", () => {
    const label = html.match(/<div[^>]*role="img"[^>]*aria-label="([^"]*tests? in the last 26 weeks[^"]*)"/)?.[1];
    expect(label).toMatch(/^\d[\d,]* tests in the last 26 weeks, \d+ active days, busiest day \d+ tests$/);
    expect(html.match(/data-step="/g)?.length).toBeGreaterThan(26 * 7 - 7);
  });

  it("gives the chart a name that points at its summary, plus a data table", () => {
    const labelledBy = html.match(/<svg[^>]*role="img"[^>]*aria-labelledby="([^"]+)"/)?.[1];
    expect(labelledBy).toBeTruthy();
    const summary = html.match(new RegExp(`<p[^>]*id="${labelledBy!.replace(/[:]/g, "\\$&")}"[^>]*>([^<]*)</p>`))?.[1];
    expect(summary).toMatch(/^Words per minute over 15 seconds: starts at 140, peaks at 160, ends at 148\. Errors in 3 seconds\.$/);
    expect(html).toContain("<caption>Last test, per second</caption>");
    expect(html.match(/<tr>/g)).toHaveLength(16); // header + 15 seconds
  });

  it("shows the last test details with the absolute date before mount", () => {
    expect(text).toContain("time 15");
    expect(text).toMatch(/wpm\s+148/);
    expect(text).toMatch(/acc\s+96%/);
    expect(text).toContain("raw 154");
    expect(text).toContain("consistency 85%");
    expect(html).toMatch(/<time[^>]*dateTime="\d{4}-\d{2}-\d{2}T[^"]*Z"/);
  });

  it("links out safely", () => {
    const links = anchors(html);
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      expect(link).toContain('target="_blank"');
      expect(link).toContain('rel="noopener noreferrer"');
      expect(link).toContain(`href="${MONKEYTYPE_PROFILE_URL}"`);
    }
    expect(text).toContain("open in monkeytype (opens in a new tab)");
  });

  it("has no inline cursor style and no raw-HTML injection", () => {
    expect(html).not.toMatch(/cursor\s*:/i);
    expect(html).not.toContain("dangerouslySetInnerHTML");
  });
});

describe("MonkeytypeScreen when unavailable", () => {
  it.each(["no-key", "upstream"] as const)("shows a message and the open link, with no stats (%s)", (reason) => {
    const html = render({ status: "unavailable", reason });
    const text = textOf(html);
    expect(text).toContain("stats unavailable");
    expect(text).toContain("couldn't load monkeytype stats right now.");
    expect(text).toContain("open in monkeytype");
    expect(text).not.toMatch(/\d/);
    expect(html).toContain(`href="${MONKEYTYPE_PROFILE_URL}"`);
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).not.toMatch(/<h1/);
    expect(html).not.toContain("role=\"progressbar\"");
  });
});

describe("MonkeytypeScreen with missing sections", () => {
  const headings = {
    stats: "Typing totals",
    personalBests: "Personal bests",
    leaderboards: "all-time leaderboard",
    activity: "in the last 26 weeks",
    lastTest: "last test",
  } as const;

  it.each(Object.keys(headings) as Array<keyof typeof headings>)("omits %s when null and renders the others", (key) => {
    const html = render(okData({ [key]: null } as Partial<OkData>));
    expect(html).not.toContain(headings[key]);
    for (const other of Object.keys(headings) as Array<keyof typeof headings>) {
      if (other !== key) expect(html, `${other} should still render`).toContain(headings[other]);
    }
    expect(html).toContain("Chrome0");
    expect(html).toContain("open in monkeytype");
  });

  it("still renders the profile and the link when every optional section is null", () => {
    const html = render(okData({ stats: null, personalBests: null, leaderboards: null, activity: null, lastTest: null }));
    expect(html).toContain("Chrome0");
    expect(html).toContain("open in monkeytype");
    for (const heading of Object.values(headings)) expect(html).not.toContain(heading);
  });

  it("hides joined date and streak rows when unknown", () => {
    const profile = { ...okData().profile, joinedAt: null, currentStreak: null, bestStreak: null };
    const text = textOf(render(okData({ profile })));
    expect(text).not.toContain("joined");
    expect(text).not.toContain("streak");
  });

  it("shows - for one unknown streak", () => {
    const profile = { ...okData().profile, currentStreak: null };
    const html = render(okData({ profile }));
    expect(textOf(html)).toMatch(/streak\s+-\s+best\s+12 days/);
  });

  it("shows not ranked and a dash for a missing leaderboard entry", () => {
    const html = render(okData({ leaderboards: { "15": null, "60": { rank: 3, total: 100 } } }));
    expect(html).toMatch(/<li[^>]*><span[^>]*>15 seconds: not ranked<\/span>/);
    expect(html).toMatch(/<li[^>]*><span[^>]*>60 seconds: 3rd, top 3.00%<\/span>/);
  });

  it("omits the xp bar when the level span is unknown", () => {
    const profile = { ...okData().profile, xpForNextLevel: 0 };
    expect(render(okData({ profile }))).not.toContain('role="progressbar"');
  });

  it("omits consistency, chars and chart when the last test lacks them", () => {
    const lastTest = { ...okData().lastTest!, consistency: null, chars: null, series: null };
    const html = render(okData({ lastTest }));
    const text = textOf(html);
    expect(text).toContain("last test");
    expect(text).not.toContain("consistency");
    expect(text).not.toContain("incorrect");
    expect(html).not.toMatch(/<svg[^>]*role="img"/);
    expect(html).not.toContain("Last test, per second");
  });

  it("omits the chart for an empty series", () => {
    const lastTest = { ...okData().lastTest!, series: { wpm: [], burst: [], err: [] } };
    expect(render(okData({ lastTest }))).not.toContain("Last test, per second");
  });

  it("renders a heatmap with no tests", () => {
    const base = okData().activity!;
    const activity = { ...base, days: base.days.map(() => null), total: 0 };
    const html = render(okData({ activity }));
    expect(html).toContain("0 tests in the last 26 weeks, 0 active days, busiest day 0 tests");
  });

  it("shows zero totals without a completion percentage when no tests were started", () => {
    const html = render(okData({ stats: { started: 0, completed: 0, timeTypingSeconds: 0 } }));
    expect(textOf(html)).toContain("started 0 completed 0");
    expect(textOf(html)).toContain("00:00:00");
    expect(html).not.toContain("NaN");
  });
});

describe("hostile text", () => {
  it("escapes an HTML-looking name instead of injecting it", () => {
    const profile = { ...okData().profile, name: "<img src=x onerror=alert(1)>" };
    const html = render(okData({ profile }));
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
  });

  it("never renders undefined or NaN anywhere on a full screen", () => {
    const html = render(okData());
    expect(html).not.toMatch(/NaN|undefined|\[object/);
  });
});

describe("MonkeytypeTopBar", () => {
  const html = renderToStaticMarkup(
    <MonkeytypeTopBar ruled={false} profileUrl={MONKEYTYPE_PROFILE_URL} backRef={createRef<HTMLButtonElement>()} onBack={() => undefined} />,
  );

  it("has a Back button and a safe external profile link", () => {
    expect(html).toMatch(/<button[^>]*aria-label="Back to Home Screen"/);
    const link = anchors(html)[0]!;
    expect(link).toContain('aria-label="Open Monkeytype profile (opens in a new tab)"');
    expect(link).toContain('target="_blank"');
    expect(link).toContain('rel="noopener noreferrer"');
  });

  it("always shows the app title", () => {
    expect(textOf(html)).toBe("monkeytype");
  });
});

describe("monkeytype sources", () => {
  const dir = join(process.cwd(), "components", "phone", "monkeytype");
  const sources = readdirSync(dir).filter((f) => /\.(tsx?|css)$/.test(f) && !f.includes(".test."));

  it("finds the sources", () => {
    expect(sources.length).toBeGreaterThan(10);
  });

  it.each(sources.filter((f) => f.endsWith("sx")))("%s never uses dangerouslySetInnerHTML or an inline cursor style", (file) => {
    const code = readFileSync(join(dir, file), "utf8");
    expect(code).not.toContain("dangerouslySetInnerHTML");
    expect(code).not.toMatch(/style=\{\{[^}]*cursor/);
  });
});
