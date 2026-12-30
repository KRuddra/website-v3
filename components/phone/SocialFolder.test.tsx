import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { SocialFolder } from "@/components/phone/SocialFolder";
import { LINKEDIN_PROFILE } from "@/lib/linkedinProfile";
import { PHONE_SOCIAL_FOLDER } from "@/lib/phoneData";

// next/font is a build-time transform, so the loader is not callable under Vitest.
vi.mock("./discord/discordFont", () => ({ discordFallbackFont: { variable: "font-discord-fallback" } }));

// No DOM environment or testing library is installed, so only the initial
// (closed) render can be checked here; open/close behaviour is not covered.
describe("SocialFolder closed render", () => {
  const html = renderToStaticMarkup(<SocialFolder folder={PHONE_SOCIAL_FOLDER} linkedin={LINKEDIN_PROFILE} />);

  it("exposes one folder button that announces a dialog and is collapsed", () => {
    expect(html).toContain(`aria-label="${PHONE_SOCIAL_FOLDER.title} folder"`);
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain('aria-expanded="false"');
  });

  it("mounts neither the folder dialog nor the LinkedIn screen until opened", () => {
    expect(html).not.toContain('role="dialog"');
    expect(html).not.toContain("data-linkedin-screen");
    expect(html).not.toContain("LinkedIn profile");
  });

  it("does not leak any in-folder links or LinkedIn buttons while closed", () => {
    expect(html).not.toContain("<a ");
    expect(html.split("<button").length - 1).toBe(1);
  });
});
