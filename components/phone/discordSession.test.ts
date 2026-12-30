import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import sample from "@/lib/__fixtures__/lanyardDnd.json";
import type { PresenceOutcome } from "@/lib/discordState";
import { LANYARD_SOCKET_URL } from "@/lib/lanyard";
import { MAX_SOCKET_ATTEMPTS, nextBackoff } from "@/lib/lanyardSocket";
import { startPresenceSession } from "./discordSession";

const USER_ID = "677534545045618708";

/** The few parts of WebSocket the session touches. */
class FakeSocket {
  static all: FakeSocket[] = [];
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;
  sent: string[] = [];
  closed = false;
  constructor(readonly url: string) {
    FakeSocket.all.push(this);
  }
  send(payload: string): void {
    this.sent.push(payload);
  }
  close(): void {
    this.closed = true;
    this.onclose?.();
  }
  receive(frame: unknown): void {
    this.onmessage?.({ data: typeof frame === "string" ? frame : JSON.stringify(frame) });
  }
  /** The server hangs up or the network drops. */
  drop(): void {
    this.onclose?.();
  }
}

class FakeDocument {
  hidden = false;
  private listeners = new Set<() => void>();
  addEventListener(_type: string, fn: () => void): void {
    this.listeners.add(fn);
  }
  removeEventListener(_type: string, fn: () => void): void {
    this.listeners.delete(fn);
  }
  get listenerCount(): number {
    return this.listeners.size;
  }
  setHidden(hidden: boolean): void {
    this.hidden = hidden;
    for (const fn of [...this.listeners]) fn();
  }
}

let doc: FakeDocument;
let fetchImpl: ReturnType<typeof vi.fn>;
let outcomes: Array<{ outcome: PresenceOutcome; failed: number }>;

const okResponse = () => new Response(JSON.stringify(sample));

function start(hasValue?: () => boolean): () => void {
  return startPresenceSession({
    hasValue,
    userId: USER_ID,
    onOutcome: (outcome, failed) => outcomes.push({ outcome, failed }),
    createSocket: (url) => new FakeSocket(url) as unknown as WebSocket,
    fetchImpl: fetchImpl as unknown as typeof fetch,
  });
}

const last = () => FakeSocket.all[FakeSocket.all.length - 1] as FakeSocket;
const hello = (interval = 30_000) => ({ op: 1, d: { heartbeat_interval: interval } });
const update = (status = "online") => ({ op: 0, t: "PRESENCE_UPDATE", d: { ...sample.data, discord_status: status } });

beforeEach(() => {
  vi.useFakeTimers();
  FakeSocket.all = [];
  doc = new FakeDocument();
  vi.stubGlobal("document", doc);
  fetchImpl = vi.fn(async () => okResponse());
  outcomes = [];
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("startPresenceSession", () => {
  it("does one REST fetch and opens the Lanyard socket", async () => {
    const stop = start();
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0]?.[0]).toBe(`https://api.lanyard.rest/v1/users/${USER_ID}`);
    expect(FakeSocket.all).toHaveLength(1);
    expect(last().url).toBe(LANYARD_SOCKET_URL);
    expect(outcomes[0]?.outcome).toMatchObject({ ok: true, presence: { status: "dnd" } });
    stop();
  });

  it("skips the REST fetch when a value is already held, leaving it to the socket", async () => {
    const stop = start(() => true);
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(FakeSocket.all).toHaveLength(1);
    stop();
  });

  it("subscribes to the right id on hello and heartbeats at the advertised interval", async () => {
    const stop = start();
    last().receive(hello(20_000));
    expect(last().sent.map((s) => JSON.parse(s))).toEqual([{ op: 2, d: { subscribe_to_id: USER_ID } }]);

    await vi.advanceTimersByTimeAsync(19_999);
    expect(last().sent).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(last().sent.map((s) => JSON.parse(s))[1]).toEqual({ op: 3 });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(last().sent).toHaveLength(3);
    stop();
  });

  it("emits a validated presence for INIT_STATE and PRESENCE_UPDATE pushes", async () => {
    const stop = start();
    await vi.advanceTimersByTimeAsync(0);
    outcomes = [];
    last().receive({ op: 0, t: "INIT_STATE", d: sample.data });
    last().receive(update("idle"));
    expect(outcomes.map((o) => (o.outcome.ok ? o.outcome.presence.status : "fail"))).toEqual(["dnd", "idle"]);
    expect(outcomes.every((o) => o.failed === 0)).toBe(true);
    stop();
  });

  it("ignores unknown events and the heartbeat ack without emitting", async () => {
    const stop = start();
    await vi.advanceTimersByTimeAsync(0);
    outcomes = [];
    last().receive({ op: 0, t: "SOMETHING_ELSE", d: {} });
    last().receive({ op: 3 });
    expect(outcomes).toEqual([]);
    stop();
  });

  it("reports a malformed push as a failure instead of throwing", async () => {
    const stop = start();
    await vi.advanceTimersByTimeAsync(0);
    outcomes = [];
    last().receive("not json");
    last().receive({ op: 0, t: "PRESENCE_UPDATE", d: { discord_status: "online" } });
    expect(outcomes).toHaveLength(2);
    expect(outcomes.every((o) => !o.outcome.ok)).toBe(true);
    expect(outcomes.map((o) => o.failed)).toEqual([1, 2]);
    stop();
  });

  it("reports a failed REST fetch with the failure count", async () => {
    fetchImpl.mockResolvedValue(new Response("{}", { status: 500 }));
    const stop = start();
    await vi.advanceTimersByTimeAsync(0);
    expect(outcomes[0]).toEqual({ outcome: { ok: false, reason: "HTTP 500" }, failed: 1 });
    stop();
  });

  it("drops a REST answer that arrives after a newer push", async () => {
    let release: (res: Response) => void = () => undefined;
    fetchImpl.mockImplementation(() => new Promise<Response>((resolve) => (release = resolve)));
    const stop = start();
    last().receive(update("online"));
    release(okResponse()); // the older REST answer says "dnd"
    await vi.advanceTimersByTimeAsync(0);
    const statuses = outcomes.map((o) => (o.outcome.ok ? o.outcome.presence.status : "fail"));
    expect(statuses).toEqual(["online"]);
    stop();
  });

  it("closes a socket that never says hello within the handshake timeout, then reconnects", async () => {
    const stop = start();
    await vi.advanceTimersByTimeAsync(9_999);
    expect(last().closed).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(FakeSocket.all[0]?.closed).toBe(true);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(FakeSocket.all).toHaveLength(2);
    stop();
  });

  it("does not poll or retry while the socket stays up", async () => {
    const stop = start();
    last().receive(hello());
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(FakeSocket.all).toHaveLength(1);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    stop();
  });

  describe("reconnect and polling fallback", () => {
    it("reconnects with doubling delays after the socket drops", async () => {
      const stop = start();
      for (const delay of [1_000, 2_000, 4_000]) {
        const before = FakeSocket.all.length;
        last().drop();
        await vi.advanceTimersByTimeAsync(delay - 1);
        expect(FakeSocket.all).toHaveLength(before);
        await vi.advanceTimersByTimeAsync(1);
        expect(FakeSocket.all).toHaveLength(before + 1);
      }
      stop();
    });

    it("starts polling after MAX_SOCKET_ATTEMPTS failed reconnects, then polls every 30s", async () => {
      const stop = start();
      await vi.advanceTimersByTimeAsync(0);
      for (let i = 0; i < MAX_SOCKET_ATTEMPTS; i++) {
        last().drop();
        await vi.advanceTimersByTimeAsync(nextBackoff(i));
      }
      expect(FakeSocket.all).toHaveLength(MAX_SOCKET_ATTEMPTS + 1);
      expect(fetchImpl).toHaveBeenCalledTimes(1);

      last().drop(); // the attempt after the last allowed one: no more sockets, polling instead
      await vi.advanceTimersByTimeAsync(0);
      expect(fetchImpl).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(FakeSocket.all).toHaveLength(MAX_SOCKET_ATTEMPTS + 1);
      expect(fetchImpl).toHaveBeenCalledTimes(4);
      stop();
    });

    it("resets the backoff once a push arrives", async () => {
      const stop = start();
      last().drop();
      await vi.advanceTimersByTimeAsync(1_000);
      last().drop();
      await vi.advanceTimersByTimeAsync(2_000);
      last().receive(update());
      const before = FakeSocket.all.length;
      last().drop();
      await vi.advanceTimersByTimeAsync(1_000); // back to the first delay
      expect(FakeSocket.all).toHaveLength(before + 1);
      stop();
    });

    it("keeps reporting failures while polling against a dead API", async () => {
      fetchImpl.mockRejectedValue(new TypeError("offline"));
      const stop = start();
      await vi.advanceTimersByTimeAsync(0);
      for (let i = 0; i < MAX_SOCKET_ATTEMPTS; i++) {
        last().drop();
        await vi.advanceTimersByTimeAsync(nextBackoff(i));
      }
      last().drop();
      await vi.advanceTimersByTimeAsync(30_000);
      expect(outcomes.at(-1)?.failed).toBeGreaterThanOrEqual(3);
      expect(outcomes.every((o) => !o.outcome.ok)).toBe(true);
      stop();
    });
  });

  describe("teardown", () => {
    it("closes the socket, clears every timer and listener, and goes quiet on stop", async () => {
      const stop = start();
      await vi.advanceTimersByTimeAsync(0);
      last().receive(hello());
      expect(vi.getTimerCount()).toBeGreaterThan(0);
      const socket = last();
      const emitted = outcomes.length;

      stop();

      expect(socket.closed).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
      expect(doc.listenerCount).toBe(0);
      socket.receive(update("idle"));
      await vi.advanceTimersByTimeAsync(10 * 60_000);
      expect(outcomes).toHaveLength(emitted);
      expect(FakeSocket.all).toHaveLength(1);
    });

    it("does not reconnect after stop even if the socket close fires", async () => {
      const stop = start();
      stop();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(FakeSocket.all).toHaveLength(1);
    });

    it("stops polling on stop", async () => {
      const stop = start();
      for (let i = 0; i < MAX_SOCKET_ATTEMPTS; i++) {
        last().drop();
        await vi.advanceTimersByTimeAsync(nextBackoff(i));
      }
      last().drop();
      await vi.advanceTimersByTimeAsync(0);
      stop();
      const calls = fetchImpl.mock.calls.length;
      await vi.advanceTimersByTimeAsync(5 * 60_000);
      expect(fetchImpl).toHaveBeenCalledTimes(calls);
      expect(vi.getTimerCount()).toBe(0);
    });

    it("aborts a request still in flight on stop", async () => {
      let signal: AbortSignal | undefined;
      fetchImpl.mockImplementation((_url: string, init: RequestInit) => {
        signal = init.signal ?? undefined;
        return new Promise<Response>(() => undefined);
      });
      const stop = start();
      expect(signal?.aborted).toBe(false);
      stop();
      expect(signal?.aborted).toBe(true);
    });

    it("abandons a request that takes longer than the timeout", async () => {
      let signal: AbortSignal | undefined;
      fetchImpl.mockImplementation((_url: string, init: RequestInit) => {
        signal = init.signal ?? undefined;
        return new Promise<Response>(() => undefined);
      });
      const stop = start();
      await vi.advanceTimersByTimeAsync(10_000);
      expect(signal?.aborted).toBe(true);
      stop();
    });
  });

  describe("tab visibility", () => {
    it("does not report the abort from hiding the tab as a failure", async () => {
      let rejectFetch: (error: unknown) => void = () => undefined;
      fetchImpl.mockImplementation(
        (_url: string, init: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            rejectFetch = reject;
            init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
          }),
      );
      const stop = start();
      doc.setHidden(true);
      await vi.advanceTimersByTimeAsync(0);
      rejectFetch(new Error("late"));
      await vi.advanceTimersByTimeAsync(10_000);
      expect(outcomes).toEqual([]);
      stop();
    });

    it("does not stack heartbeat timers when hello arrives twice", async () => {
      const stop = start();
      last().receive(hello(5_000));
      last().receive(hello(5_000));
      await vi.advanceTimersByTimeAsync(5_000);
      expect(last().sent.filter((s) => JSON.parse(s).op === 3)).toHaveLength(1);
      stop();
    });

    it("does nothing at all when started in a hidden tab", async () => {
      doc.hidden = true;
      const stop = start();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(fetchImpl).not.toHaveBeenCalled();
      expect(FakeSocket.all).toHaveLength(0);
      stop();
    });

    it("tears down when the tab is hidden and starts fresh when it is shown again", async () => {
      const stop = start();
      await vi.advanceTimersByTimeAsync(0);
      last().receive(hello());
      const first = last();

      doc.setHidden(true);
      expect(first.closed).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
      await vi.advanceTimersByTimeAsync(5 * 60_000);
      expect(FakeSocket.all).toHaveLength(1);

      doc.setHidden(false);
      await vi.advanceTimersByTimeAsync(0);
      expect(FakeSocket.all).toHaveLength(2);
      expect(fetchImpl).toHaveBeenCalledTimes(2);
      stop();
    });
  });

  it("survives a socket factory that throws, retrying with backoff", async () => {
    let calls = 0;
    const stop = startPresenceSession({
      userId: USER_ID,
      onOutcome: (outcome, failed) => outcomes.push({ outcome, failed }),
      createSocket: () => {
        calls += 1;
        throw new Error("blocked by CSP");
      },
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(calls).toBe(2);
    stop();
  });

  it("closes the socket if sending the init frame throws", async () => {
    const stop = start();
    const socket = last();
    socket.send = () => {
      throw new Error("InvalidStateError");
    };
    expect(() => socket.receive(hello())).not.toThrow();
    expect(socket.closed).toBe(true);
    stop();
  });
});
