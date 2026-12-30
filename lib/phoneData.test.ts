import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  PHONE_APPS,
  PHONE_DOCK,
  PHONE_NAME,
  PHONE_PARAGRAPHS,
  PHONE_SCREEN,
  PHONE_SOCIALS,
  PHONE_SOCIAL_FOLDER,
  PHONE_WEATHER,
  PhoneDataError,
} from "@/lib/phoneData";
import { bio, socialLinks } from "@/lib/data";
import { HOME_SLOTS, WEATHER, buildTapTargets } from "@/lib/phoneLayout";
import type { PhoneApp } from "@/types/phone";

const PUBLIC_DIR = path.join(process.cwd(), "public");

const allApps: PhoneApp[] = [...PHONE_APPS, ...PHONE_DOCK, ...PHONE_SOCIAL_FOLDER.apps];

describe("phone screen structure", () => {
  it("has an app for every app slot", () => {
    const appSlotIds = HOME_SLOTS.filter((s) => s.kind === "app").map((s) => s.id);
    expect(PHONE_APPS.map((a) => a.id)).toEqual(appSlotIds);
    expect(PHONE_APPS.map((a) => a.name)).toEqual(["Notes", "myBJJ", "Monkeytype"]);
  });

  it("has Claude, Safari and Google Maps in the dock, in that order", () => {
    expect(PHONE_DOCK.map((a) => a.name)).toEqual(["Claude", "Safari", "Google Maps"]);
    expect(PHONE_DOCK.map((a) => a.id)).toEqual(["claude", "safari", "maps"]);
  });

  it("has one dock app per dock tap target", () => {
    expect(PHONE_DOCK).toHaveLength(buildTapTargets().filter((t) => t.zone === "dock").length);
  });

  it("has no app id that is also a slot id except the ones the slots expect", () => {
    const slotIds = new Set(HOME_SLOTS.map((s) => s.id));
    for (const a of PHONE_APPS) expect(slotIds.has(a.id), a.id).toBe(true);
    for (const a of PHONE_DOCK) expect(slotIds.has(a.id), a.id).toBe(false);
  });

  it("matches the folder slot with the Social folder", () => {
    expect(HOME_SLOTS.find((s) => s.kind === "folder")?.id).toBe(PHONE_SOCIAL_FOLDER.id);
    expect(PHONE_SOCIAL_FOLDER.title).toBe("Social Networking");
    expect(PHONE_SOCIAL_FOLDER.label).toBe("Social");
  });

  it("PHONE_SCREEN carries the same content as the individual exports", () => {
    expect(PHONE_SCREEN).toMatchObject({
      apps: PHONE_APPS,
      socialFolder: PHONE_SOCIAL_FOLDER,
      dock: PHONE_DOCK,
      weather: PHONE_WEATHER,
    });
    expect(PHONE_SCREEN).not.toHaveProperty("statusTime");
  });

  it("starts the Spotify widget in the unavailable state, with no art or link", () => {
    const { spotify } = PHONE_SCREEN;
    expect(spotify.status).toBe("unavailable");
    expect(spotify.title).toBe("Spotify");
    expect(spotify.artists).toEqual(["Unavailable"]);
    expect(spotify.artUrl).toBeUndefined();
    expect(spotify.url).toBeUndefined();
  });
});

describe("social folder", () => {
  const byId = (id: string) => PHONE_SOCIAL_FOLDER.apps.find((a) => a.id === id);

  it("lists LinkedIn, Discord and Instagram in order", () => {
    expect(PHONE_SOCIAL_FOLDER.apps.map((a) => a.name)).toEqual(["LinkedIn", "Discord", "Instagram"]);
  });

  it("gives LinkedIn the http(s) href from lib/data", () => {
    const expected = socialLinks.find((l) => l.label === "LinkedIn")?.href;
    expect(expected).toBeDefined();
    expect(byId("linkedin")?.href).toBe(expected);
    expect(byId("linkedin")?.href).toMatch(/^https?:\/\/\S+$/);
  });

  it("gives Discord its profile link as the fallback behind its in-phone screen", () => {
    expect(byId("discord")?.screen).toBe("discord");
    expect(byId("discord")?.href).toBe("https://discord.com/users/677534545045618708");
  });

  it("opens the in-phone Instagram screen, with the profile URL as the fallback href", () => {
    expect(byId("instagram")?.screen).toBe("instagram");
    expect(byId("instagram")?.href).toBe("https://www.instagram.com/ruddrak_/");
  });

  it("never has an empty or non-http(s) href", () => {
    for (const a of PHONE_SOCIAL_FOLDER.apps) {
      if ("href" in a) expect(a.href).toMatch(/^https?:\/\/\S+$/);
    }
  });

  it("fits the folder's mini icon grid", () => {
    expect(PHONE_SOCIAL_FOLDER.apps.length).toBeGreaterThanOrEqual(1);
    expect(PHONE_SOCIAL_FOLDER.apps.length).toBeLessThanOrEqual(9);
  });
});

describe("weather placeholder", () => {
  it("is the dash state, never a sample reading", () => {
    expect(PHONE_WEATHER.status).toBe("placeholder");
    expect(PHONE_WEATHER.isDay).toBe(true);
    expect(PHONE_WEATHER.city).toBe("--");
    expect(PHONE_WEATHER.temperature).toBe("--\u00B0");
    expect(PHONE_WEATHER.condition).toBe("Weather");
    expect(PHONE_WEATHER.conditionGlyph).toBeNull();
    expect(PHONE_WEATHER.source).toBeNull();
    expect(PHONE_WEATHER.range).toBe("H:--\u00B0 L:--\u00B0");
    expect(PHONE_WEATHER.accessibleName).toBe("Weather, currently unavailable");
  });

  it("has one dash column per strip column, with no glyph", () => {
    expect(PHONE_WEATHER.hours).toHaveLength(WEATHER.strip.columns);
    for (const h of PHONE_WEATHER.hours) {
      expect(h).toEqual({ label: "--", glyph: null, temperature: "--\u00B0" });
    }
  });

  it("has non-empty text everywhere", () => {
    const texts = [
      PHONE_WEATHER.city,
      PHONE_WEATHER.temperature,
      PHONE_WEATHER.condition,
      PHONE_WEATHER.range,
      ...PHONE_WEATHER.hours.flatMap((h) => [h.label, h.temperature]),
    ];
    for (const t of texts) expect(t.trim()).not.toBe("");
  });
});

describe("phone data integrity", () => {
  it("has non-empty id and name on every app and mini icon", () => {
    for (const a of allApps) {
      expect(a.id.trim()).not.toBe("");
      expect(a.name.trim()).not.toBe("");
      expect(a.icon.trim()).not.toBe("");
    }
  });

  it("has unique ids across apps, dock and mini icons", () => {
    const ids = allApps.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("resolves every icon path to an existing file under public/", () => {
    const missing = allApps
      .filter((a) => !existsSync(path.join(PUBLIC_DIR, a.icon)))
      .map((a) => `${a.id}: ${a.icon}`);
    expect(missing).toEqual([]);
  });

  it("uses root-relative icon paths to image files", () => {
    for (const a of allApps) expect(a.icon, a.id).toMatch(/^\/phone\/icons\/.+\.(jpe?g|png|webp|svg)$/);
  });

  it("has non-empty files for every icon", () => {
    for (const a of allApps) expect(statSync(path.join(PUBLIC_DIR, a.icon)).size, a.icon).toBeGreaterThan(0);
  });
});

describe("phone text content", () => {
  it("uses the bio name", () => {
    expect(PHONE_NAME).toBe(bio.name);
  });

  it("has non-empty text in every segment and absolute, mailto or in-page hrefs", () => {
    for (const seg of PHONE_PARAGRAPHS.flat()) {
      expect(seg.text).not.toBe("");
      if (seg.href) expect(seg.href).toMatch(/^(https?:\/\/|mailto:|#)/);
    }
  });

  it("links the bio entries to the same URLs as lib/data", () => {
    const hrefFor = (text: string) => PHONE_PARAGRAPHS.flat().find((s) => s.text === text)?.href;
    expect(hrefFor("University of Waterloo")).toBe(bio.intro.find((s) => s.text === "University of Waterloo")?.href);
    expect(hrefFor("Essos")).toBe(bio.intro.find((s) => s.text === "Essos")?.href);
  });

  it("exposes GitHub, LinkedIn and Email socials matching lib/data", () => {
    expect(PHONE_SOCIALS.map((s) => s.label)).toEqual(["GitHub", "LinkedIn", "Email"]);
    for (const s of PHONE_SOCIALS) {
      expect(s.href).toBe(socialLinks.find((l) => l.label === s.label)?.href);
    }
  });
});

describe("PhoneDataError", () => {
  afterEach(() => {
    vi.doUnmock("@/lib/data");
    vi.resetModules();
  });

  it("is an Error subclass with its own name", () => {
    const err = new PhoneDataError("boom");
    expect(err).toBeInstanceOf(Error);
    expect(err).toBeInstanceOf(PhoneDataError);
    expect(err.name).toBe("PhoneDataError");
    expect(err.message).toBe("boom");
  });

  it("is thrown at import time when a social link is missing", async () => {
    vi.resetModules();
    vi.doMock("@/lib/data", () => ({
      bio: { name: "X", intro: bio.intro },
      socialLinks: socialLinks.filter((l) => l.label !== "GitHub"),
    }));
    await expect(import("@/lib/phoneData")).rejects.toThrow("Missing social link: GitHub");
  });

  it("is thrown at import time when a bio link has no href", async () => {
    vi.resetModules();
    vi.doMock("@/lib/data", () => ({
      bio: { name: "X", intro: bio.intro.map((s) => (s.text === "Essos" ? { text: s.text } : s)) },
      socialLinks,
    }));
    await expect(import("@/lib/phoneData")).rejects.toThrow("Missing bio link: Essos");
  });
});

describe("PHONE_PARAGRAPHS second paragraph", () => {
  it("names Amazon and Arbor, then BlueDot and Atelier", () => {
    const text = (PHONE_PARAGRAPHS[1] ?? []).map((s) => s.text).join("");
    expect(text).toBe("I've interned at Amazon this summer where I worked on Arbor, built data pipelines at BlueDot and co-founded Atelier.");
  });
});
