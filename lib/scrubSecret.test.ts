import { describe, expect, it } from "vitest";
import { scrubGoogleKeys, scrubSecret } from "@/lib/scrubSecret";

const KEY = "AIzaSy-SECRET key/with+odd&chars=1";

describe("scrubSecret", () => {
  it("replaces every occurrence", () => {
    expect(scrubSecret(`a ${KEY} b ${KEY}`, KEY)).toBe("a [key] b [key]");
  });

  it("replaces the percent-encoded and form-encoded spellings, as seen in script URLs", () => {
    const url = `https://x/js?key=${encodeURIComponent(KEY)}&k2=${new URLSearchParams({ k: KEY }).toString().slice(2)}`;
    const scrubbed = scrubSecret(url, KEY);
    expect(scrubbed).not.toContain("SECRET");
    expect(scrubbed).toBe("https://x/js?key=[key]&k2=[key]");
  });

  it("leaves text without the secret alone", () => {
    expect(scrubSecret("nothing here", KEY)).toBe("nothing here");
  });

  it("does nothing for an empty secret instead of splitting between every character", () => {
    expect(scrubSecret("abc", "")).toBe("abc");
  });

  it("treats the secret literally, not as a pattern", () => {
    expect(scrubSecret("a.c abc", "a.c")).toBe("[key] abc");
  });
});

describe("scrubGoogleKeys", () => {
  it("replaces anything shaped like a Google API key", () => {
    const key = `AIza${"a1_-".repeat(8)}abc`;
    expect(scrubGoogleKeys(`url?key=${key}&x=1 and ${key}`)).toBe("url?key=[key]&x=1 and [key]");
  });

  it("leaves other text alone", () => {
    expect(scrubGoogleKeys("AIza short, nothing here")).toBe("AIza short, nothing here");
  });
});
