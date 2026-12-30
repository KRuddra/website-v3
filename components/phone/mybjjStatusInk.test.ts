import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(process.cwd(), "components/phone/phone.module.css"), "utf8");

describe("status-ink selector", () => {
  it("flips to dark ink for LinkedIn and myBJJ while not closing", () => {
    const rule = /\.screen:has\(([^{]*)\)\s*\{[^}]*--status-ink:\s*#000/.exec(css);
    expect(rule).not.toBeNull();
    const selector = rule?.[1] ?? "";
    expect(selector).toContain("[data-linkedin-screen]");
    expect(selector).toContain("[data-mybjj-screen]");
    expect(selector).toContain(':not([data-phase="closing"])');
  });
});
