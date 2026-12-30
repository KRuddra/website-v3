/**
 * How a visitor key (from `visitorKey`) is looked up among the stored entries. Stored `ip` values are the raw
 * header text, so the database can only narrow the candidates; the caller confirms each with `visitorKey`.
 */
export type SignerLookup =
  | { kind: "ipv4"; address: string }
  /** `firstHextet` is lower case without leading zeros, exactly as `visitorKey` writes it. */
  | { kind: "ipv6"; firstHextet: string };

const IPV4_KEY = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const IPV6_KEY = /^([0-9a-f]{1,4}):[0-9a-f]{1,4}:[0-9a-f]{1,4}:[0-9a-f]{1,4}::\/64$/;

/** The lookup for a visitor key, or null when the key is not a valid IP (the "local" visitor, or garbage): nothing may be queried. */
export function lookupFor(visitor: string): SignerLookup | null {
  if (IPV4_KEY.test(visitor) && visitor.split(".").every((octet) => Number(octet) <= 255)) return { kind: "ipv4", address: visitor };
  const firstHextet = IPV6_KEY.exec(visitor)?.[1];
  return firstHextet ? { kind: "ipv6", firstHextet } : null;
}

/** Escapes the characters that mean something to LIKE and ILIKE (`%`, `_`) and the escape character itself (`\`). */
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/** A value inside a PostgREST `or(...)` list, double-quoted so `:`, `,` and `(` in it are plain text. */
export function quoteFilterValue(value: string): string {
  return `"${value.replace(/[\\"]/g, (char) => `\\${char}`)}"`;
}

/**
 * ILIKE patterns for every spelling of an IPv6 address whose first hextet is `firstHextet`: leading zeros, an
 * opening bracket, and, for a first hextet of 0, an address written with "::" at the start (which has no first hextet).
 */
export function ipv6Patterns(firstHextet: string): string[] {
  const starts: string[] = [];
  for (let zeros = 0; firstHextet.length + zeros <= 4; zeros++) starts.push(`${"0".repeat(zeros)}${firstHextet}:`);
  if (firstHextet === "0") starts.push(":");
  return starts.flatMap((start) => [`${escapeLike(start)}%`, `[${escapeLike(start)}%`]);
}
