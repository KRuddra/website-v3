import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TapTargets } from "@/components/phone/TapTargets";
import { buildTapTargets } from "@/lib/phoneLayout";

// Same approach as SocialFolder.test.tsx: static render, no DOM.
describe("TapTargets", () => {
  const targets = buildTapTargets();

  it("marks every tap region data-cursor-hover so the cursor dot grows over it", () => {
    const html = renderToStaticMarkup(<TapTargets />);
    const spans = html.split("<span").length - 1;
    expect(spans).toBe(targets.length);
    expect(html.split("data-cursor-hover").length - 1).toBe(spans);
  });

  it("omits skipped ids", () => {
    const html = renderToStaticMarkup(<TapTargets skipIds={[targets[0].id]} />);
    expect(html.split("<span").length - 1).toBe(targets.length - 1);
  });
});
