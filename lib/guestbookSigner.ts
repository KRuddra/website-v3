import { LOCAL_VISITOR, visitorOf } from "@/lib/claudeChatApi";

/** What is kept about whoever signed. Stored with the entry and never sent to a browser. */
export interface GuestbookSigner {
  ip: string | null;
  country: string | null;
  region: string | null;
  city: string | null;
  userAgent: string | null;
  referer: string | null;
  acceptLanguage: string | null;
}

export const SIGNER_FIELD_MAX = 500;

/** Trimmed, control characters removed, cut to 500 characters (not splitting a surrogate pair); null when nothing is left. */
export function cleanSignerField(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) return null;
  const clean = raw.replace(/\p{Cc}/gu, "").trim();
  if (clean === "") return null;
  return Array.from(clean).slice(0, SIGNER_FIELD_MAX).join("").trim() || null;
}

/** Vercel percent-encodes the city. A malformed escape keeps the raw text rather than failing the post. */
export function decodeHeaderValue(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch (error) {
    if (error instanceof URIError) return raw;
    throw error;
  }
}

/** The full address, from the same source as the visitor key: only believed on Vercel. */
function addressOf(request: Request, trustForwardedFor: boolean): string | null {
  if (visitorOf(request, trustForwardedFor) === LOCAL_VISITOR) return null;
  return request.headers.get("x-forwarded-for")?.split(",")[0] ?? null;
}

export function extractSigner(request: Request, trustForwardedFor: boolean): GuestbookSigner {
  const header = (name: string): string | null => request.headers.get(name);
  // Anyone can send these headers when the app is not behind Vercel, so they are believed on the same condition as the address.
  const vercelHeader = (name: string): string | null => (trustForwardedFor ? header(name) : null);
  const city = vercelHeader("x-vercel-ip-city");
  return {
    ip: cleanSignerField(addressOf(request, trustForwardedFor)),
    country: cleanSignerField(vercelHeader("x-vercel-ip-country")),
    region: cleanSignerField(vercelHeader("x-vercel-ip-country-region")),
    city: cleanSignerField(city === null ? null : decodeHeaderValue(city)),
    userAgent: cleanSignerField(header("user-agent")),
    referer: cleanSignerField(header("referer")),
    acceptLanguage: cleanSignerField(header("accept-language")),
  };
}
