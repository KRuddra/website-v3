import { describe, expect, it } from "vitest";
import { cleanSignerField, decodeHeaderValue, extractSigner, SIGNER_FIELD_MAX } from "./guestbookSigner";

function req(headers: Record<string, string>): Request {
  return new Request("http://localhost/api/guestbook", { method: "POST", headers });
}

describe("cleanSignerField", () => {
  it("trims, strips control characters and nulls the empty", () => {
    expect(cleanSignerField("  a\u0000b\u0007c\n ")).toBe("abc");
    expect(cleanSignerField("  \n ")).toBeNull();
    expect(cleanSignerField(null)).toBeNull();
    expect(cleanSignerField(undefined)).toBeNull();
  });

  it("cuts to 500 characters without splitting a surrogate pair", () => {
    expect(cleanSignerField("x".repeat(900))).toHaveLength(SIGNER_FIELD_MAX);
    const cut = cleanSignerField("😀".repeat(600))!;
    expect(Array.from(cut)).toHaveLength(SIGNER_FIELD_MAX);
    expect(cut).not.toContain("�");
  });
});

describe("decodeHeaderValue", () => {
  it("decodes percent escapes and keeps a malformed value as is", () => {
    expect(decodeHeaderValue("S%C3%A3o%20Paulo")).toBe("São Paulo");
    expect(decodeHeaderValue("100%")).toBe("100%");
  });
});

describe("extractSigner", () => {
  const headers = {
    "x-forwarded-for": "203.0.113.9, 10.0.0.1",
    "x-vercel-ip-country": "CA",
    "x-vercel-ip-country-region": "ON",
    "x-vercel-ip-city": "Kitchener%0A%2C%20ON",
    "user-agent": "UA/1.0",
    referer: "https://example.com/phone",
    "accept-language": "en-CA,en;q=0.9",
  };

  it("reads every field on Vercel, with the full first address", () => {
    expect(extractSigner(req(headers), true)).toEqual({
      ip: "203.0.113.9",
      country: "CA",
      region: "ON",
      city: "Kitchener, ON", // the encoded newline is stripped
      userAgent: "UA/1.0",
      referer: "https://example.com/phone",
      acceptLanguage: "en-CA,en;q=0.9",
    });
  });

  it("keeps the full IPv6 address, not the /64", () => {
    expect(extractSigner(req({ "x-forwarded-for": "2001:db8:1:2:3:4:5:6" }), true).ip).toBe("2001:db8:1:2:3:4:5:6");
  });

  it("does not trust x-forwarded-for off Vercel, and absent headers are null", () => {
    const signer = extractSigner(req({ "x-forwarded-for": "203.0.113.9" }), false);
    expect(signer.ip).toBeNull();
    expect(signer.country).toBeNull();
    expect(signer.city).toBeNull();
    expect(signer.userAgent).toBeNull();
  });

  it("truncates a long user agent", () => {
    expect(extractSigner(req({ "user-agent": "a".repeat(2000) }), false).userAgent).toHaveLength(500);
  });
});

describe("extractSigner off Vercel", () => {
  it("ignores every x-vercel-ip header, which anyone can send, as it ignores the forwarded address", () => {
    const signer = extractSigner(
      req({
        "x-forwarded-for": "203.0.113.9",
        "x-vercel-ip-country": "CA",
        "x-vercel-ip-country-region": "ON",
        "x-vercel-ip-city": "Waterloo",
        "user-agent": "UA/1.0",
      }),
      false,
    );
    expect(signer).toEqual({ ip: null, country: null, region: null, city: null, userAgent: "UA/1.0", referer: null, acceptLanguage: null });
  });
});
