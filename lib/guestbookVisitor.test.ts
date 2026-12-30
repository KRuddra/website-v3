import { describe, expect, it } from "vitest";
import { escapeLike, ipv6Patterns, lookupFor, quoteFilterValue } from "./guestbookVisitor";

describe("lookupFor", () => {
  it("looks an IPv4 key up by address", () => {
    expect(lookupFor("203.0.113.9")).toEqual({ kind: "ipv4", address: "203.0.113.9" });
  });

  it("looks an IPv6 /64 key up by its first hextet", () => {
    expect(lookupFor("2001:db8:1:2::/64")).toEqual({ kind: "ipv6", firstHextet: "2001" });
    expect(lookupFor("0:0:0:0::/64")).toEqual({ kind: "ipv6", firstHextet: "0" });
  });

  it.each(["local", "", "999.1.1.1", "1.2.3", "1.2.3.4.5", "2001:db8::/64", "2001:db8:1:2::", "xyz:db8:1:2::/64", "1.2.3.4%", "a_b:c:d:e::/64", "garbage text"])("returns null for %j, which is not a valid IP key", (key) => {
    expect(lookupFor(key)).toBeNull();
  });
});

describe("escapeLike", () => {
  it("escapes %, _ and the backslash", () => {
    expect(escapeLike("a%b_c\\d")).toBe("a\\%b\\_c\\\\d");
  });

  it("leaves the characters of an IP alone", () => {
    expect(escapeLike("2001:db8.1[]")).toBe("2001:db8.1[]");
  });
});

describe("quoteFilterValue", () => {
  it("double-quotes a value and escapes quotes and backslashes", () => {
    expect(quoteFilterValue('a"b\\c,d')).toBe('"a\\"b\\\\c,d"');
  });
});

describe("ipv6Patterns", () => {
  it("covers leading zeros and a bracket", () => {
    expect(ipv6Patterns("2001")).toEqual(["2001:%", "[2001:%"]);
    expect(ipv6Patterns("1")).toEqual(["1:%", "[1:%", "01:%", "[01:%", "001:%", "[001:%", "0001:%", "[0001:%"]);
  });

  it("adds the :: start for a first hextet of 0", () => {
    expect(ipv6Patterns("0")).toContain(":%");
    expect(ipv6Patterns("0")).toContain("[:%");
    expect(ipv6Patterns("1")).not.toContain(":%");
  });

  it("escapes LIKE metacharacters in what it is given", () => {
    expect(ipv6Patterns("a_%d")).toEqual(["a\\_\\%d:%", "[a\\_\\%d:%"]);
  });
});
