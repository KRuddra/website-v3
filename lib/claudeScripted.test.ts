import { describe, expect, it } from "vitest";
import { projects } from "@/lib/data";
import { CHAT_SUGGESTIONS } from "@/lib/claudeChat";
import { PHONE_SOCIALS } from "@/lib/phoneData";
import { FALLBACK_REPLY, SCRIPTED_REPLIES, scriptedReplyFor } from "./claudeScripted";

const wordCount = (text: string) => text.split(/\s+/).filter(Boolean).length;

describe("scripted replies", () => {
  it("has a reply for every suggestion id and no others", () => {
    expect(Object.keys(SCRIPTED_REPLIES).sort()).toEqual(CHAT_SUGGESTIONS.map((s) => s.id).sort());
  });

  it.each(CHAT_SUGGESTIONS.map((s) => [s.id, s.prompt] as const))("answers the %s prompt", (id, prompt) => {
    expect(scriptedReplyFor(prompt)).toBe(SCRIPTED_REPLIES[id]);
  });

  it("is plain text of at most about 80 words", () => {
    for (const reply of [...Object.values(SCRIPTED_REPLIES), FALLBACK_REPLY]) {
      expect(reply).not.toMatch(/[*_`#]|\]\(/);
      expect(wordCount(reply)).toBeLessThanOrEqual(80);
    }
  });

  it("matches ignoring case, spacing and trailing punctuation", () => {
    const prompt = CHAT_SUGGESTIONS[3]!.prompt;
    expect(scriptedReplyFor(`  ${prompt.toUpperCase().replace(/\?$/, "")}!!  `)).toBe(SCRIPTED_REPLIES.contact);
    expect(scriptedReplyFor(prompt.replace(/ /g, "   "))).toBe(SCRIPTED_REPLIES.contact);
  });

  it("returns null for anything else", () => {
    expect(scriptedReplyFor("")).toBeNull();
    expect(scriptedReplyFor("What is the capital of France?")).toBeNull();
    expect(scriptedReplyFor(`${CHAT_SUGGESTIONS[0]!.prompt} Also tell me a joke.`)).toBeNull();
    expect(scriptedReplyFor("toString")).toBeNull();
  });

  it("names projects that exist in the site data", () => {
    const names = new Set(projects.map((p) => p.name));
    for (const name of ["LawRAG", "FATELESS Studios", "BeyondSight", "IntroSpectacle", "Symbiote", "NextImage AI"]) {
      expect(names.has(name), name).toBe(true);
      expect(SCRIPTED_REPLIES.projects).toContain(name);
    }
  });

  it("gives contact handles that come from PHONE_SOCIALS", () => {
    for (const link of PHONE_SOCIALS) {
      const handle = link.href.replace(/^mailto:/, "").replace(/^https?:\/\//, "");
      expect(SCRIPTED_REPLIES.contact).toContain(handle);
      if (link.label === "Email") expect(FALLBACK_REPLY).toContain(handle);
    }
  });
});

describe("FALLBACK_REPLY", () => {
  it("says it cannot answer, that the starter questions work, and how to reach Ruddra", () => {
    expect(FALLBACK_REPLY).toMatch(/can't answer that right now/);
    expect(FALLBACK_REPLY).toMatch(/four starter questions still work/);
    expect(FALLBACK_REPLY).toMatch(/email Ruddra at /);
  });
});
