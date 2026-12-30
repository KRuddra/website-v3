import { describe, expect, it } from "vitest";
import sample from "@/lib/__fixtures__/lanyardDnd.json";
import { LanyardError } from "@/lib/lanyard";
import {
  BACKOFF_CAP_MS,
  OP_EVENT,
  OP_HEARTBEAT,
  OP_HELLO,
  OP_INITIALIZE,
  applyEvent,
  heartbeatIntervalFromHello,
  heartbeatPayload,
  initPayload,
  nextBackoff,
  parseFrame,
} from "@/lib/lanyardSocket";


describe("parseFrame", () => {
  it("parses a hello frame", () => {
    expect(parseFrame('{"op":1,"d":{"heartbeat_interval":30000}}')).toEqual({
      op: OP_HELLO,
      d: { heartbeat_interval: 30000 },
    });
  });

  it("keeps the event name for op 0", () => {
    expect(parseFrame('{"op":0,"t":"PRESENCE_UPDATE","d":{}}')).toMatchObject({ op: 0, t: "PRESENCE_UPDATE" });
  });

  it.each([
    ["binary data", new ArrayBuffer(2)],
    ["undefined", undefined],
    ["invalid JSON", "{nope"],
    ["JSON that is not an object", "[1]"],
    ["JSON null", "null"],
    ["an object without a numeric op", '{"op":"1"}'],
  ])("throws LanyardError for %s", (_name, raw) => {
    expect(() => parseFrame(raw)).toThrow(LanyardError);
  });
});

describe("heartbeatIntervalFromHello", () => {
  const hello = (d: unknown) => ({ op: OP_HELLO, d });

  it("uses the interval Lanyard sends", () => {
    expect(heartbeatIntervalFromHello(hello({ heartbeat_interval: 30_000 }))).toBe(30_000);
  });

  it("clamps an absurdly small or large interval", () => {
    expect(heartbeatIntervalFromHello(hello({ heartbeat_interval: 1 }))).toBe(5_000);
    expect(heartbeatIntervalFromHello(hello({ heartbeat_interval: 0 }))).toBe(5_000);
    expect(heartbeatIntervalFromHello(hello({ heartbeat_interval: 10 ** 9 }))).toBe(120_000);
  });

  it.each([
    ["a non-hello op", { op: OP_EVENT, d: { heartbeat_interval: 30000 } }],
    ["no d", { op: OP_HELLO }],
    ["a string interval", hello({ heartbeat_interval: "30000" })],
    ["a missing interval", hello({})],
    ["a NaN interval", hello({ heartbeat_interval: Number.NaN })],
    ["an infinite interval", hello({ heartbeat_interval: Number.POSITIVE_INFINITY })],
  ])("throws LanyardError for %s", (_name, frame) => {
    expect(() => heartbeatIntervalFromHello(frame)).toThrow(LanyardError);
  });
});

describe("payloads", () => {
  it("subscribes to the given user id with op 2", () => {
    expect(JSON.parse(initPayload("677534545045618708"))).toEqual({
      op: OP_INITIALIZE,
      d: { subscribe_to_id: "677534545045618708" },
    });
  });

  it("sends a bare op 3 heartbeat", () => {
    expect(JSON.parse(heartbeatPayload())).toEqual({ op: OP_HEARTBEAT });
  });
});

describe("applyEvent", () => {
  it("replaces the presence on INIT_STATE", () => {
    const next = applyEvent({ op: OP_EVENT, t: "INIT_STATE", d: { ...sample.data, discord_status: "online" } });
    expect(next?.status).toBe("online");
  });

  it("replaces the presence on PRESENCE_UPDATE", () => {
    const next = applyEvent({ op: OP_EVENT, t: "PRESENCE_UPDATE", d: { ...sample.data, discord_status: "idle" } });
    expect(next?.status).toBe("idle");
  });

  it("returns undefined for an unknown event name", () => {
    expect(applyEvent({ op: OP_EVENT, t: "SOMETHING_NEW", d: {} })).toBeUndefined();
    expect(applyEvent({ op: OP_EVENT, d: {} })).toBeUndefined();
  });

  it("returns undefined for unknown or non-event ops", () => {
    expect(applyEvent({ op: OP_HELLO, d: { heartbeat_interval: 1 } })).toBeUndefined();
    expect(applyEvent({ op: 99, t: "INIT_STATE", d: sample.data })).toBeUndefined();
    expect(applyEvent({ op: OP_HEARTBEAT })).toBeUndefined();
  });

  it("throws LanyardError for a malformed INIT_STATE or PRESENCE_UPDATE", () => {
    expect(() => applyEvent({ op: OP_EVENT, t: "INIT_STATE", d: null })).toThrow(LanyardError);
    expect(() => applyEvent({ op: OP_EVENT, t: "PRESENCE_UPDATE", d: { discord_status: "online" } })).toThrow(
      LanyardError,
    );
  });
});

describe("nextBackoff", () => {
  it("starts at 1 second and doubles", () => {
    expect([0, 1, 2, 3, 4].map(nextBackoff)).toEqual([1_000, 2_000, 4_000, 8_000, 16_000]);
  });

  it("stops growing at the cap", () => {
    expect(nextBackoff(5)).toBe(BACKOFF_CAP_MS);
    expect(nextBackoff(50)).toBe(BACKOFF_CAP_MS);
    expect(nextBackoff(10_000)).toBe(BACKOFF_CAP_MS);
  });

  it("never decreases as attempts grow", () => {
    let last = 0;
    for (let attempt = 0; attempt < 40; attempt++) {
      const delay = nextBackoff(attempt);
      expect(delay).toBeGreaterThanOrEqual(last);
      last = delay;
    }
  });

  it.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])("falls back to the base delay for %s", (attempt) => {
    expect(nextBackoff(attempt)).toBe(1_000);
  });
});
