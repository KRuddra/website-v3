import { describe, expect, it } from "vitest";
import { copyLabel, emailFromHref } from "./copyEmail";

describe("emailFromHref", () => {
  it("takes the address out of a mailto link, dropping any query", () => {
    expect(emailFromHref("mailto:ruddra.kantaria@uwaterloo.ca")).toBe("ruddra.kantaria@uwaterloo.ca");
    expect(emailFromHref("MAILTO:a@b.co?subject=Hi")).toBe("a@b.co");
    expect(emailFromHref("mailto:a%2Bb@c.co")).toBe("a+b@c.co");
  });

  it("is null for any other link or an empty address", () => {
    expect(emailFromHref("/work")).toBeNull();
    expect(emailFromHref("https://example.com")).toBeNull();
    expect(emailFromHref("mailto:")).toBeNull();
  });
});

describe("copyLabel", () => {
  it("says what the button does, then what happened", () => {
    expect(copyLabel("idle")).toBe("Copy email");
    expect(copyLabel("copied")).toBe("Copied");
    expect(copyLabel("failed")).toBe("Couldn't copy");
  });
});
