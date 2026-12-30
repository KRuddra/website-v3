import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getGeminiApiKey,
  getGithubToken,
  getGoogleMapsApiKey,
  getGoogleMapsMapId,
  getSpotifyCredentials,
  isGenAiDebugEnabled,
  isGeoHeaderOverrideEnabled,
  isPrintableAscii,
  isRunningOnVercel,
  shouldTrustGeoHeaders,
} from "@/lib/env";

const NAMES = ["SPOTIFY_CLIENT_ID", "SPOTIFY_CLIENT_SECRET", "SPOTIFY_REFRESH_TOKEN"] as const;

function setAll(): void {
  vi.stubEnv("SPOTIFY_CLIENT_ID", "id-1");
  vi.stubEnv("SPOTIFY_CLIENT_SECRET", "secret-2");
  vi.stubEnv("SPOTIFY_REFRESH_TOKEN", "refresh-3");
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("getSpotifyCredentials", () => {
  it("returns all three values when set", () => {
    setAll();
    expect(getSpotifyCredentials()).toStrictEqual({
      clientId: "id-1",
      clientSecret: "secret-2",
      refreshToken: "refresh-3",
    });
  });

  it("trims surrounding whitespace and newlines", () => {
    setAll();
    vi.stubEnv("SPOTIFY_CLIENT_SECRET", "  secret-2\n");
    expect(getSpotifyCredentials()?.clientSecret).toBe("secret-2");
  });

  it.each(NAMES)("is undefined when %s is unset", (name) => {
    setAll();
    vi.stubEnv(name, undefined);
    expect(getSpotifyCredentials()).toBeUndefined();
  });

  it.each(NAMES)("is undefined when %s is blank", (name) => {
    setAll();
    vi.stubEnv(name, "   ");
    expect(getSpotifyCredentials()).toBeUndefined();
  });

  it.each(NAMES)("is undefined when %s contains an inner newline", (name) => {
    setAll();
    vi.stubEnv(name, "abc\ndef");
    expect(getSpotifyCredentials()).toBeUndefined();
  });

  it.each(NAMES)("is undefined when %s contains non-ASCII or an inner space", (name) => {
    setAll();
    vi.stubEnv(name, "abcé");
    expect(getSpotifyCredentials()).toBeUndefined();
    vi.stubEnv(name, "abc def");
    expect(getSpotifyCredentials()).toBeUndefined();
    vi.stubEnv(name, "abc​def");
    expect(getSpotifyCredentials()).toBeUndefined();
  });
});

describe("isPrintableAscii", () => {
  it.each([
    ["abc-_.~123", true],
    ["", false],
    ["a b", false],
    ["a\tb", false],
    ["café", false],
    ["\u007f", false],
  ])("%j gives %s", (value, expected) => {
    expect(isPrintableAscii(value)).toBe(expected);
  });
});

describe("geolocation header trust", () => {
  it("is off by default", () => {
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("WEATHER_TRUST_GEO_HEADERS", "");
    expect(isRunningOnVercel()).toBe(false);
    expect(isGeoHeaderOverrideEnabled()).toBe(false);
    expect(shouldTrustGeoHeaders()).toBe(false);
  });

  it("trusts the headers on Vercel, which sets VERCEL=1", () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("WEATHER_TRUST_GEO_HEADERS", "");
    expect(isRunningOnVercel()).toBe(true);
    expect(shouldTrustGeoHeaders()).toBe(true);
  });

  it("trusts the headers with the development override only when it is exactly 1", () => {
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("WEATHER_TRUST_GEO_HEADERS", "1");
    expect(shouldTrustGeoHeaders()).toBe(true);
    for (const value of ["0", "true", "yes", ""]) {
      vi.stubEnv("WEATHER_TRUST_GEO_HEADERS", value);
      expect(shouldTrustGeoHeaders()).toBe(false);
    }
  });

  it("does not treat other VERCEL values as Vercel", () => {
    vi.stubEnv("WEATHER_TRUST_GEO_HEADERS", "");
    for (const value of ["0", "true", "vercel"]) {
      vi.stubEnv("VERCEL", value);
      expect(isRunningOnVercel()).toBe(false);
    }
  });
});

describe("getGithubToken", () => {
  it("returns the trimmed token", () => {
    vi.stubEnv("GITHUB_CONTRIBUTIONS_TOKEN", "  github_pat_abc123\n");
    expect(getGithubToken()).toBe("github_pat_abc123");
  });

  it.each(["", "   ", "tok en", "tok\u200Ben"])("is undefined for %j", (value) => {
    vi.stubEnv("GITHUB_CONTRIBUTIONS_TOKEN", value);
    expect(getGithubToken()).toBeUndefined();
  });

  it("is undefined when unset", () => {
    vi.stubEnv("GITHUB_CONTRIBUTIONS_TOKEN", undefined);
    expect(getGithubToken()).toBeUndefined();
  });
  it.each(["tok\nen", "tok\ten", "tökén", "tok\u00a0en"])("is undefined for an interior control or non-ASCII character %j", (value) => {
    vi.stubEnv("GITHUB_CONTRIBUTIONS_TOKEN", value);
    expect(getGithubToken()).toBeUndefined();
  });

  it("trims tabs and CRLF around an otherwise valid token", () => {
    vi.stubEnv("GITHUB_CONTRIBUTIONS_TOKEN", "\t ghp_abc\r\n");
    expect(getGithubToken()).toBe("ghp_abc");
  });
});

describe("getGeminiApiKey", () => {
  it("returns the trimmed key", () => {
    vi.stubEnv("GEMINI_API_KEY", "  AIzaabc123\n");
    expect(getGeminiApiKey()).toBe("AIzaabc123");
  });

  it("is undefined when unset", () => {
    vi.stubEnv("GEMINI_API_KEY", undefined);
    expect(getGeminiApiKey()).toBeUndefined();
  });

  it.each(["", "   ", "sk ant", "sk-ant\nabc", "AIzaé", "AIza\u200Babc"])("rejects %j", (value) => {
    vi.stubEnv("GEMINI_API_KEY", value);
    expect(getGeminiApiKey()).toBeUndefined();
  });
});

describe("getGoogleMapsApiKey and getGoogleMapsMapId", () => {
  it("returns the trimmed key", () => {
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_MAPS_API_KEY", "  AIzaSyExample-key_123\n");
    expect(getGoogleMapsApiKey()).toBe("AIzaSyExample-key_123");
  });

  it("is undefined when unset", () => {
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_MAPS_API_KEY", undefined);
    expect(getGoogleMapsApiKey()).toBeUndefined();
  });

  it.each(["", "   ", "AIza key", "AIza\nkey", "AIzaé", "AIza​key"])("rejects the key %j", (value) => {
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_MAPS_API_KEY", value);
    expect(getGoogleMapsApiKey()).toBeUndefined();
  });

  it("reads the map id from its own variable and not the key's", () => {
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_MAPS_API_KEY", "the-key");
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID", " abc123def456 ");
    expect(getGoogleMapsMapId()).toBe("abc123def456");
    expect(getGoogleMapsApiKey()).toBe("the-key");
  });

  it("has no map id when unset or malformed", () => {
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID", undefined);
    expect(getGoogleMapsMapId()).toBeUndefined();
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID", "bad id");
    expect(getGoogleMapsMapId()).toBeUndefined();
  });
});

describe(".env.example", () => {
  const example = readFileSync(join(process.cwd(), ".env.example"), "utf8");

  it("documents GEMINI_API_KEY empty, server-only and with the no-billing advice", () => {
    expect(example).toMatch(/^GEMINI_API_KEY=$/m);
    expect(example).not.toContain("NEXT_PUBLIC_GEMINI");
    expect(example).toMatch(/NO\s+billing/);
  });

  it.each(["NEXT_PUBLIC_GOOGLE_MAPS_API_KEY", "NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID"])("documents %s with an empty value", (name) => {
    expect(example).toMatch(new RegExp(`^${name}=$`, "m"));
  });
});

describe("isGenAiDebugEnabled", () => {
  it("is false when GOOGLE_GENAI_DEBUG is not defined", () => {
    vi.stubEnv("GOOGLE_GENAI_DEBUG", undefined);
    expect(isGenAiDebugEnabled()).toBe(false);
  });

  it.each(["1", "true", "0", "false", ""])("is true when it is defined as %j", (value) => {
    vi.stubEnv("GOOGLE_GENAI_DEBUG", value);
    expect(isGenAiDebugEnabled()).toBe(true);
  });
});
