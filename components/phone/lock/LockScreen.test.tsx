import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LockScreen } from "@/components/phone/lock/LockScreen";
import { LOCK, LOCK_Z_INDEX } from "@/lib/lockScreen";

// Static render, as the server sends it: no effects run, so no clock yet.
describe("LockScreen", () => {
  const html = renderToStaticMarkup(<LockScreen />);

  it("is a labelled group in front of the Home Screen", () => {
    expect(html).toMatch(/^<div[^>]*role="group"[^>]*aria-label="Lock Screen"/);
    expect(html).toContain("data-lock-screen");
    expect(html).toContain(`z-index:${LOCK_Z_INDEX}`);
  });

  it("is opened by one real button covering it, named for what it does", () => {
    const buttons = html.match(/<button[^>]*>/g) ?? [];
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).toContain('type="button"');
    expect(buttons[0]).toContain('aria-label="Open the Home Screen"');
  });

  it("renders no time or date on the server, so hydration never shows a wrong one", () => {
    expect(html).toMatch(/<time[^>]*><\/time>/);
    expect(html).toMatch(/<p[^>]*><\/p>/);
  });

  it("puts the clock between the two wallpaper layers, so the front folds cover its feet", () => {
    const svgs = [...html.matchAll(/<svg viewBox="0 0 300 650"/g)].map((m) => m.index ?? -1);
    const clock = html.indexOf("<time");
    expect(svgs).toHaveLength(2);
    expect(svgs[0]).toBeLessThan(clock);
    expect(svgs[1]).toBeGreaterThan(clock);
  });

  it("keeps wallpaper ids unique between the layers", () => {
    const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("shows the carrier, the hint and the decorative quick actions without exposing them", () => {
    expect(html).toContain(LOCK.carrier);
    expect(html).toContain("Swipe up to open");
    const hidden = html.match(/<span aria-hidden="true"/g) ?? [];
    // Carrier, the glass edge, two quick actions, hint, home indicator.
    expect(hidden.length).toBeGreaterThanOrEqual(5);
  });
});
