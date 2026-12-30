import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GithubWidget } from "@/components/phone/GithubWidget";
import { GITHUB_GRID, GITHUB_SLOT_ID, getSlot } from "@/lib/phoneLayout";

const slot = getSlot(GITHUB_SLOT_ID);

function calendarJson(weeks: number) {
  const first = Date.UTC(2025, 0, 5);
  const days = (w: number) =>
    Array.from({ length: 7 }, (_, d) => ({
      date: new Date(first + (w * 7 + d) * 86_400_000).toISOString().slice(0, 10),
      contributionCount: 2,
      contributionLevel: "THIRD_QUARTILE",
      weekday: d,
    }));
  const list = Array.from({ length: weeks }, (_, w) => ({ contributionDays: days(w) }));
  return { data: { user: { contributionsCollection: { contributionCalendar: { weeks: list } } } } };
}

async function render(): Promise<string> {
  return renderToStaticMarkup(await GithubWidget({ slot }));
}

const countOf = (html: string, colour: string) => html.split(`background:${colour}`).length - 1;

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("GithubWidget", () => {
  it("renders the all-grey placeholder linking to the profile when there is no token", async () => {
    vi.stubEnv("GITHUB_CONTRIBUTIONS_TOKEN", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const html = await render();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(html).toContain('data-placeholder="true"');
    expect(html).toContain('aria-label="GitHub contributions unavailable. Opens GitHub profile in a new tab."');
    expect(countOf(html, GITHUB_GRID.colors.none)).toBe(119);
    expect(html).not.toContain(GITHUB_GRID.colors.high);
  });

  it("renders live cells, the total in the link's name, and a safe external link", async () => {
    vi.stubEnv("GITHUB_CONTRIBUTIONS_TOKEN", "fake-token-for-test");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, status: 200, json: async () => calendarJson(20) }) as unknown as Response),
    );
    const html = await render();
    expect(html).not.toContain("data-placeholder");
    expect(countOf(html, GITHUB_GRID.colors.high)).toBe(119);
    expect(html).toContain("GitHub contributions: 238 contributions in the last 17 weeks.");
    expect(html).toContain('href="https://github.com/kruddra"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain('role="img"');
  });
});
