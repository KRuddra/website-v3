import { describe, expect, it } from "vitest";
import { createDailyPass } from "./dailyPass";

const DAY = 24 * 60 * 60 * 1000;

describe("createDailyPass", () => {
  it("lets a visitor through once per window", () => {
    const pass = createDailyPass();
    expect(pass.reserve("a", 0)).toEqual({ allowed: true });
    expect(pass.reserve("a", 1000)).toEqual({ allowed: false, reason: "held", retryAfterSeconds: DAY / 1000 - 1 });
    expect(pass.reserve("b", 1000)).toEqual({ allowed: true });
  });

  it("lets them through again when the window has passed", () => {
    const pass = createDailyPass();
    pass.reserve("a", 0);
    expect(pass.reserve("a", DAY - 1).allowed).toBe(false);
    expect(pass.reserve("a", DAY).allowed).toBe(true);
  });

  it("gives the pass back on release, so a failed attempt can be retried", () => {
    const pass = createDailyPass();
    pass.reserve("a", 0);
    pass.release("a");
    expect(pass.reserve("a", 1)).toEqual({ allowed: true });
  });

  it("refuses new visitors when the table is full, until the oldest expires", () => {
    const pass = createDailyPass({ maxVisitors: 2, windowMs: 100 });
    pass.reserve("a", 0);
    pass.reserve("b", 10);
    expect(pass.reserve("c", 20)).toEqual({ allowed: false, reason: "full", retryAfterSeconds: 1 });
    expect(pass.reserve("c", 100).allowed).toBe(true);
  });

  it("releasing someone who holds nothing does nothing", () => {
    const pass = createDailyPass();
    expect(() => pass.release("nobody")).not.toThrow();
  });

  it("says held while a request is in flight and used after a success", () => {
    const pass = createDailyPass();
    pass.reserve("a", 0);
    expect(pass.reserve("a", 1000)).toMatchObject({ allowed: false, reason: "held" });
    pass.markUsed("a");
    expect(pass.reserve("a", 2000)).toEqual({ allowed: false, reason: "used", retryAfterSeconds: DAY / 1000 - 2 });
  });

  it("release clears an in-flight hold but not a used pass", () => {
    const pass = createDailyPass();
    pass.reserve("a", 0);
    pass.markUsed("a");
    pass.release("a");
    expect(pass.reserve("a", 1)).toMatchObject({ allowed: false, reason: "used" });
  });

  it("a used pass frees again when its window has passed", () => {
    const pass = createDailyPass();
    pass.reserve("a", 0);
    pass.markUsed("a");
    expect(pass.reserve("a", DAY)).toEqual({ allowed: true });
  });

  it("keeps window order when a pass is marked used, so the oldest still expires first", () => {
    const pass = createDailyPass({ maxVisitors: 2, windowMs: 100 });
    pass.reserve("a", 0);
    pass.reserve("b", 10);
    pass.markUsed("a");
    expect(pass.reserve("c", 20)).toMatchObject({ allowed: false, reason: "full", retryAfterSeconds: 1 });
    expect(pass.reserve("c", 100).allowed).toBe(true);
  });

  it("marking someone who holds nothing does nothing", () => {
    const pass = createDailyPass();
    expect(() => pass.markUsed("nobody")).not.toThrow();
    expect(pass.reserve("nobody", 0)).toEqual({ allowed: true });
  });
});
