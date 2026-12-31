import { describe, expect, it } from "vitest";
import nextConfig from "./next.config";

describe("next.config redirects", () => {
  it("sends the old /phone page to the home page, permanently", async () => {
    const redirects = (await nextConfig.redirects?.()) ?? [];
    expect(redirects).toContainEqual({ source: "/phone", destination: "/", permanent: true });
  });

  it("matches /phone exactly, so images under /phone/ are not redirected", async () => {
    const redirects = (await nextConfig.redirects?.()) ?? [];
    for (const r of redirects) expect(r.source).not.toMatch(/^\/phone\/|:path|\(/);
  });
});
