import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { RESUME_PDF_SHA256, RESUME_TEXT } from "./resumeText";

describe("RESUME_TEXT", () => {
  it("was extracted from the resume the site serves now (extract it again when the PDF changes)", () => {
    const pdf = readFileSync(join(process.cwd(), "public", "resume.pdf"));
    expect(createHash("sha256").update(pdf).digest("hex")).toBe(RESUME_PDF_SHA256);
  });

  it("has the resume's content but no phone number", () => {
    expect(RESUME_TEXT).toContain("Technical Skills");
    expect(RESUME_TEXT).toContain("Amazon");
    expect(RESUME_TEXT).not.toMatch(/\(\d{3}\)\s*\d{3}-\d{4}/);
  });
});
