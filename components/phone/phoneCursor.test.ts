import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const PHONE_DIR = join(process.cwd(), "components", "phone");

function cssFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return cssFiles(path);
    return entry.name.endsWith(".css") ? [path] : [];
  });
}

/** Lines that set the native cursor, ignoring comments. */
function cursorDeclarations(file: string): string[] {
  const withoutComments = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  return withoutComments.split("\n").filter((line) => /(^|[\s;{])cursor\s*:/.test(line));
}

describe("phone styles and the site's dot cursor", () => {
  it("finds the phone stylesheets", () => {
    expect(cssFiles(PHONE_DIR).length).toBeGreaterThan(0);
  });

  // The site hides the native cursor and draws a dot instead. Any `cursor:` rule in the
  // phone brings the native cursor back on top of the dot (as the Instagram screen once did).
  it.each(cssFiles(PHONE_DIR))("%s sets no native cursor", (file) => {
    expect(cursorDeclarations(file)).toEqual([]);
  });
});
