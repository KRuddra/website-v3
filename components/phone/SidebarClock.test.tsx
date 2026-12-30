import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SidebarClock } from "@/components/phone/SidebarClock";
import { CLOCK_PLACEHOLDER } from "@/lib/torontoClock";

describe("SidebarClock server render", () => {
  const html = renderToStaticMarkup(<SidebarClock />);

  it("is a <time> holding the placeholder, so the width is reserved", () => {
    expect(html).toMatch(/^<time\b/);
    expect(html).toContain(`>${CLOCK_PLACEHOLDER}</time>`);
  });

  it("is stable: two renders give identical markup and no dateTime", () => {
    expect(renderToStaticMarkup(<SidebarClock />)).toBe(html);
    expect(html).not.toContain("datetime");
  });

  it("hides the placeholder from sight and from assistive tech", () => {
    expect(html).toContain('aria-hidden="true"');
    expect(html).toMatch(/class="[^"]*clockPending/);
  });
});
