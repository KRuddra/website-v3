import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PhoneInfoColumn } from "@/components/phone/PhoneInfoColumn";
import { PHONE_PARAGRAPHS, PHONE_SOCIALS } from "@/lib/phoneData";

const html = renderToStaticMarkup(<PhoneInfoColumn paragraphs={PHONE_PARAGRAPHS} socials={PHONE_SOCIALS} />);

describe("PhoneInfoColumn", () => {
  it("has no heading: the name lives in the sidebar", () => {
    expect(html).not.toMatch(/<h[1-6]\b/);
  });

  it("has no fixed 668px height", () => {
    expect(html).not.toContain("668");
    // The root element carries no inline style at all (the icons' own 36px boxes are further in).
    expect(html).toMatch(/^<div class="[^"]*">/);
  });

  it("renders every segment's text, in a paragraph per group", () => {
    expect(html.match(/<p\b/g)).toHaveLength(PHONE_PARAGRAPHS.length);
    const text = html.replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'");
    for (const segment of PHONE_PARAGRAPHS.flat()) expect(text).toContain(segment.text);
  });

  it("links each linked segment, with new-tab attributes on external hrefs only", () => {
    for (const segment of PHONE_PARAGRAPHS.flat()) {
      if (!segment.href) continue;
      const anchor = html.match(new RegExp(`<a [^>]*href="${segment.href}"[^>]*>${segment.text}</a>`))?.[0];
      expect(anchor, segment.text).toBeDefined();
      if (segment.href.startsWith("http")) {
        expect(anchor).toContain('target="_blank"');
        expect(anchor).toContain('rel="noopener noreferrer"');
      } else {
        expect(anchor).not.toContain("target=");
      }
    }
  });

  it("keeps the tapAround class on the link that shakes the phone, and only on it", () => {
    const shaking = PHONE_PARAGRAPHS.flat().filter((s) => s.shakesPhone);
    expect(shaking).toHaveLength(1);
    expect(html.match(/tapAround/g)).toHaveLength(1);
    expect(html).toMatch(new RegExp(`<a class="[^"]*tapAround[^"]*" href="#home-screen"[^>]*>${shaking[0]?.text}</a>`));
  });

  it("renders the social icon row with one labelled link per social", () => {
    expect(html).toContain('aria-label="Social links"');
    for (const s of PHONE_SOCIALS) expect(html).toContain(`aria-label="${s.label}"`);
  });
});
