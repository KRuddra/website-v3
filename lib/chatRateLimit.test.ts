import { describe, expect, it } from "vitest";
import { MAX_TRACKED_VISITORS, PER_VISITOR_LIMIT, TOTAL_LIMIT, WINDOW_MS, createChatRateLimiter } from "./chatRateLimit";

describe("createChatRateLimiter", () => {
  it("uses 20 per visitor and 300 in total per 24 hours by default", () => {
    expect(PER_VISITOR_LIMIT).toBe(20);
    expect(TOTAL_LIMIT).toBe(300);
    expect(WINDOW_MS).toBe(86_400_000);
  });

  it("allows a visitor up to the limit, then refuses with Retry-After seconds", () => {
    const limiter = createChatRateLimiter({ perVisitor: 3 });
    for (let i = 0; i < 3; i++) expect(limiter.check("a", 1_000)).toEqual({ allowed: true });
    expect(limiter.check("a", 1_000 + 60_000)).toEqual({ allowed: false, retryAfterSeconds: Math.ceil((WINDOW_MS - 60_000) / 1000) });
  });

  it("counts each visitor separately", () => {
    const limiter = createChatRateLimiter({ perVisitor: 1 });
    expect(limiter.check("a", 0).allowed).toBe(true);
    expect(limiter.check("b", 0).allowed).toBe(true);
    expect(limiter.check("a", 0).allowed).toBe(false);
  });

  it("refuses everyone once the site total is used", () => {
    const limiter = createChatRateLimiter({ perVisitor: 10, total: 2 });
    expect(limiter.check("a", 0).allowed).toBe(true);
    expect(limiter.check("b", 0).allowed).toBe(true);
    expect(limiter.check("c", 0)).toMatchObject({ allowed: false });
  });

  it("does not spend site quota on a request refused for the visitor", () => {
    const limiter = createChatRateLimiter({ perVisitor: 1, total: 2 });
    limiter.check("a", 0);
    limiter.check("a", 0);
    limiter.check("a", 0);
    expect(limiter.check("b", 0).allowed).toBe(true);
  });

  it("starts a fresh window after 24 hours", () => {
    const limiter = createChatRateLimiter({ perVisitor: 1, total: 1 });
    expect(limiter.check("a", 0).allowed).toBe(true);
    expect(limiter.check("a", WINDOW_MS - 1).allowed).toBe(false);
    expect(limiter.check("a", WINDOW_MS).allowed).toBe(true);
  });

  it("reports at least one second to wait", () => {
    const limiter = createChatRateLimiter({ perVisitor: 1 });
    limiter.check("a", 0);
    expect(limiter.check("a", WINDOW_MS - 1)).toEqual({ allowed: false, retryAfterSeconds: 1 });
  });

  it("drops expired visitors so the map stays bounded", () => {
    const limiter = createChatRateLimiter({ maxVisitors: 2 });
    limiter.check("a", 0);
    limiter.check("b", 10);
    expect(limiter.check("c", 20)).toMatchObject({ allowed: false });
    expect(limiter.check("c", WINDOW_MS + 5).allowed).toBe(true);
  });

  it("refuses a new visitor when the map is full, but still serves a tracked one", () => {
    const limiter = createChatRateLimiter({ maxVisitors: 1 });
    limiter.check("a", 0);
    expect(limiter.check("b", 1)).toEqual({ allowed: false, retryAfterSeconds: Math.ceil((WINDOW_MS - 1) / 1000) });
    expect(limiter.check("a", 1).allowed).toBe(true);
  });

  it("caps tracked visitors at 5,000", () => {
    expect(MAX_TRACKED_VISITORS).toBe(5_000);
  });
});
