import { afterEach, describe, expect, it, vi } from "vitest";
import sample from "@/lib/__fixtures__/lanyardDnd.json";
import { DISCORD_PROFILE } from "@/lib/discordProfile";
import {
  MAX_FAILED_POLLS,
  UNKNOWN_PRESENCE,
  describeFailure,
  dropStale,
  failed,
  nextFailureCount,
  nextPresence,
  presenceUrl,
  reportWarnings,
  requestPresence,
} from "@/lib/discordState";
import type { PresenceOutcome } from "@/lib/discordState";
import { LanyardError } from "@/lib/lanyard";
import type { DiscordPresence } from "@/types/discord";

const GOOD: DiscordPresence = {
  status: "online",
  platforms: { desktop: true, mobile: false, web: false },
  badges: ["hypesquad-balance"],
  fetchedAt: 100,
};
const ok = (presence: DiscordPresence): PresenceOutcome => ({ ok: true, presence });

function respond(body: unknown, init?: ResponseInit): typeof fetch {
  return vi.fn(async () => new Response(JSON.stringify(body), init)) as unknown as typeof fetch;
}

describe("UNKNOWN_PRESENCE", () => {
  it("claims nothing: unknown status, no platforms, no activity, no custom status", () => {
    expect(UNKNOWN_PRESENCE.status).toBe("unknown");
    expect(UNKNOWN_PRESENCE.platforms).toEqual({ desktop: false, mobile: false, web: false });
    expect(UNKNOWN_PRESENCE.activity).toBeUndefined();
    expect(UNKNOWN_PRESENCE.customStatus).toBeUndefined();
    expect(UNKNOWN_PRESENCE.badges).toEqual([]);
  });

  it("pairs with the static profile so the screen has a name, bio and badge row at first paint", () => {
    expect(DISCORD_PROFILE.name).not.toBe("");
    expect(DISCORD_PROFILE.badges.length).toBeGreaterThan(0);
  });
});

describe("requestPresence", () => {
  it("requests the user's Lanyard URL without credentials or cache", async () => {
    const fetchImpl = respond(sample);
    await requestPresence("677534545045618708", new AbortController().signal, fetchImpl, () => 5);
    const [url, init] = vi.mocked(fetchImpl).mock.calls[0] ?? [];
    expect(url).toBe("https://api.lanyard.rest/v1/users/677534545045618708");
    expect(init).toMatchObject({ cache: "no-store", credentials: "omit" });
  });

  it("returns a validated view stamped with the injected clock", async () => {
    const outcome = await requestPresence("1", new AbortController().signal, respond(sample), () => 777);
    expect(outcome).toMatchObject({ ok: true, presence: { status: "dnd", fetchedAt: 777 } });
  });

  it("fails (never throws) on an HTTP error", async () => {
    const outcome = await requestPresence("1", new AbortController().signal, respond({}, { status: 404 }));
    expect(outcome).toEqual({ ok: false, reason: "HTTP 404" });
  });

  it("fails on a malformed body", async () => {
    const outcome = await requestPresence("1", new AbortController().signal, respond({ success: true, data: {} }));
    expect(outcome.ok).toBe(false);
  });

  it("fails on non-JSON", async () => {
    const fetchImpl = vi.fn(async () => new Response("<html>")) as unknown as typeof fetch;
    expect((await requestPresence("1", new AbortController().signal, fetchImpl)).ok).toBe(false);
  });

  it("fails on a network error", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    }) as unknown as typeof fetch;
    expect(await requestPresence("1", new AbortController().signal, fetchImpl)).toEqual({
      ok: false,
      reason: "TypeError: Failed to fetch",
    });
  });
});

describe("nextPresence", () => {
  it("replaces unknown with a good value", () => {
    expect(nextPresence(UNKNOWN_PRESENCE, ok(GOOD))).toBe(GOOD);
  });

  it("keeps the last good value after a failure", () => {
    expect(nextPresence(GOOD, failed("HTTP 500"))).toBe(GOOD);
  });

  it("returns the same object when nothing but fetchedAt changed, so React skips the render", () => {
    expect(nextPresence(GOOD, ok({ ...GOOD, fetchedAt: 999 }))).toBe(GOOD);
  });

  it("takes a changed status", () => {
    const next = { ...GOOD, status: "idle" as const };
    expect(nextPresence(GOOD, ok(next))).toBe(next);
  });

  it("takes a newly started activity", () => {
    const next: DiscordPresence = { ...GOOD, activity: { kind: "game", name: "G" } };
    expect(nextPresence(GOOD, ok(next))).toBe(next);
  });
});

describe("failure tracking and unreachable state", () => {
  it("counts failures in a row and resets on success", () => {
    let count = 0;
    count = nextFailureCount(count, failed("x"));
    count = nextFailureCount(count, failed("x"));
    expect(count).toBe(2);
    expect(nextFailureCount(count, ok(GOOD))).toBe(0);
  });

  it("keeps showing data until MAX_FAILED_POLLS failures in a row", () => {
    expect(dropStale(GOOD, MAX_FAILED_POLLS - 1)).toBe(GOOD);
  });

  it("goes back to the offline-looking unknown view when unreachable", () => {
    expect(dropStale(GOOD, MAX_FAILED_POLLS)).toBe(UNKNOWN_PRESENCE);
    expect(dropStale(GOOD, MAX_FAILED_POLLS + 5)).toBe(UNKNOWN_PRESENCE);
  });

  it("leaves an already unknown presence alone", () => {
    expect(dropStale(UNKNOWN_PRESENCE, 10)).toBe(UNKNOWN_PRESENCE);
  });
});

describe("helpers", () => {
  it("describes failures", () => {
    expect(describeFailure(new LanyardError("bad"))).toBe("bad");
    expect(describeFailure(new RangeError("r"))).toBe("RangeError: r");
    expect(describeFailure("weird")).toBe("request failed");
  });

  it("builds the presence URL", () => {
    expect(presenceUrl("9")).toBe("https://api.lanyard.rest/v1/users/9");
  });
});

describe("reportWarnings", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("logs each distinct warning once, with the discord prefix, in development", () => {
    vi.stubEnv("NODE_ENV", "development");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    reportWarnings(["spotify is not an object", "spotify is not an object"]);
    reportWarnings(["spotify is not an object", "an activity is malformed and was dropped"]);
    expect(warn.mock.calls.map((c) => c[0])).toEqual([
      "[discord] lanyard data: spotify is not an object",
      "[discord] lanyard data: an activity is malformed and was dropped",
    ]);
    warn.mockRestore();
  });

  it("stays silent outside development", () => {
    vi.stubEnv("NODE_ENV", "production");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    reportWarnings(["something new"]);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
