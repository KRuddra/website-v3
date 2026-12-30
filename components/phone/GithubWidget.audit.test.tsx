import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GithubWidget } from "@/components/phone/GithubWidget";
import { GITHUB_UNAVAILABLE_NAME } from "@/lib/githubContributions";
import { PHONE_GITHUB_URL } from "@/lib/phoneData";
import { GITHUB_GRID, GITHUB_SLOT_ID, getSlot } from "@/lib/phoneLayout";

const slot = getSlot(GITHUB_SLOT_ID);
const TOKEN = "ghp_FAKEsecretTOKEN0123456789abcdefXYZ";
const FIRST_SUNDAY = Date.UTC(2025, 0, 5);

function week(w: number, weekdays = [0, 1, 2, 3, 4, 5, 6], count = 2) {
  return {
    contributionDays: weekdays.map((d) => ({
      date: new Date(FIRST_SUNDAY + (w * 7 + d) * 86_400_000).toISOString().slice(0, 10),
      contributionCount: count,
      contributionLevel: "THIRD_QUARTILE",
      weekday: d,
    })),
  };
}
const calendar = (weeks: unknown[]) => ({
  data: { user: { contributionsCollection: { contributionCalendar: { weeks } } } },
});

const render = async () => renderToStaticMarkup(await GithubWidget({ slot }));
const stubFetch = (impl: () => Promise<unknown>) => vi.stubGlobal("fetch", vi.fn(impl));
const ok = (json: unknown) => async () => ({ ok: true, status: 200, json: async () => json });
const cellCount = (html: string) =>
  Object.values(GITHUB_GRID.colors).reduce((n, c) => n + html.split(`background:${c}`).length - 1, 0);
const anchors = (html: string) => html.match(/<a\b[^>]*>/g) ?? [];

beforeEach(() => {
  vi.stubEnv("GITHUB_CONTRIBUTIONS_TOKEN", TOKEN);
  for (const m of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, m).mockImplementation(() => undefined);
  }
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("GithubWidget markup", () => {
  it("has exactly one safe external anchor with the profile URL and the live name", async () => {
    stubFetch(ok(calendar(Array.from({ length: 17 }, (_, w) => week(w)))));
    const html = await render();
    const [a, ...rest] = anchors(html);
    expect(rest).toHaveLength(0);
    expect(a).toContain(`href="${PHONE_GITHUB_URL}"`);
    expect(PHONE_GITHUB_URL).toBe("https://github.com/kruddra");
    expect(a).toContain('target="_blank"');
    const rel = /rel="([^"]*)"/.exec(a!)?.[1]?.split(/\s+/) ?? [];
    expect(rel).toEqual(expect.arrayContaining(["noopener", "noreferrer"]));
    expect(a).toContain('aria-label="GitHub contributions: 238 contributions in the last 17 weeks. Opens GitHub profile in a new tab."');
    expect(a).not.toContain("aria-hidden");
    expect(html).not.toContain("data-placeholder");
  });

  it("hides the decorative cells from assistive technology and keeps them out of the link", async () => {
    stubFetch(ok(calendar(Array.from({ length: 17 }, (_, w) => week(w)))));
    const html = await render();
    const hiddenStart = html.indexOf('aria-hidden="true"');
    expect(hiddenStart).toBeGreaterThanOrEqual(0);
    expect(html.match(/aria-hidden/g)).toHaveLength(1);
    // Every cell sits before the anchor, inside the aria-hidden container; the anchor is an empty element.
    const anchorStart = html.indexOf("<a ");
    expect(html.lastIndexOf(`background:${GITHUB_GRID.colors.high}`)).toBeLessThan(anchorStart);
    expect(html).toMatch(/<a\b[^>]*><\/a>/);
    expect(html).not.toContain('role="img"');
  });

  it("renders the placeholder marker only without data, with the unavailable name and 119 grey cells", async () => {
    vi.stubEnv("GITHUB_CONTRIBUTIONS_TOKEN", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const html = await render();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(html.match(/data-placeholder/g)).toHaveLength(1);
    expect(anchors(html)).toHaveLength(1);
    expect(html).toContain(`aria-label="${GITHUB_UNAVAILABLE_NAME}"`);
    expect(html).toContain(`href="${PHONE_GITHUB_URL}"`);
    expect(cellCount(html)).toBe(119);
    expect(html.split(`background:${GITHUB_GRID.colors.none}`).length - 1).toBe(119);
  });

  it.each([
    ["17 full weeks", Array.from({ length: 17 }, (_, w) => week(w)), 119],
    ["53 weeks", Array.from({ length: 53 }, (_, w) => week(w)), 119],
    ["3 weeks", Array.from({ length: 3 }, (_, w) => week(w)), 21],
    ["a partial current week (Tue)", [...Array.from({ length: 16 }, (_, w) => week(w)), week(16, [0, 1, 2])], 115],
  ])("renders one cell per displayed day: %s", async (_n, weeks, expected) => {
    stubFetch(ok(calendar(weeks)));
    expect(cellCount(await render())).toBe(expected);
  });

  it("does not draw grey cells for days that have not happened yet", async () => {
    stubFetch(ok(calendar([...Array.from({ length: 16 }, (_, w) => week(w)), week(16, [0, 1])])));
    const html = await render();
    expect(html.split(`background:${GITHUB_GRID.colors.none}`).length - 1).toBe(0);
  });

  it.each([
    ["status 401 echoing headers", async () => ({ ok: false, status: 401, json: async () => ({ message: `bearer ${TOKEN}` }) })],
    ["200 with GraphQL errors", ok({ errors: [{ message: `Authorization: bearer ${TOKEN}` }] })],
    ["thrown fetch", async () => { throw Object.assign(new TypeError(`bearer ${TOKEN}`), { cause: new Error(TOKEN) }); }],
    ["malformed JSON", async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError(TOKEN); } })],
    ["success with the token echoed in extra fields", ok({ ...calendar([week(0)]), extensions: { echo: TOKEN } })],
  ])("never puts the token in the markup: %s", async (_n, impl) => {
    stubFetch(impl as () => Promise<unknown>);
    const html = await render();
    expect(html).not.toContain(TOKEN);
    expect(html).not.toContain("FAKEsecret");
    expect(anchors(html)).toHaveLength(1);
  });

  it("falls back to the placeholder on a failed request", async () => {
    stubFetch(async () => ({ ok: false, status: 500, json: async () => ({}) }));
    const html = await render();
    expect(html).toContain('data-placeholder="true"');
    expect(html).toContain(GITHUB_UNAVAILABLE_NAME);
  });
});
