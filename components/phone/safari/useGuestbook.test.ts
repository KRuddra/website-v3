import type * as React from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { NOTE_ENTRY } from "@/lib/__fixtures__/guestbookEntries";
import type { GuestbookClient, PostResult } from "@/types/guestbook";

// A minimal stand-in for the React hooks the guestbook hook uses, so it runs in the node environment.
// `rerender()` plays the part of a re-render: it calls the hook again and sees the latest state.
const harness = vi.hoisted(() => ({
  state: undefined as unknown,
  refs: [] as { current: unknown }[],
  refIndex: 0,
  cleanups: [] as (() => void)[],
}));

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof React>();
  return {
    ...actual,
    useReducer: (reducer: (s: unknown, a: unknown) => unknown, initial: unknown) => {
      if (harness.state === undefined) harness.state = initial;
      return [harness.state, (action: unknown) => void (harness.state = reducer(harness.state, action))];
    },
    useRef: (initial: unknown) => {
      const slot = (harness.refs[harness.refIndex] ??= { current: initial });
      harness.refIndex += 1;
      return slot;
    },
    useCallback: (fn: unknown) => fn,
    useEffect: (effect: () => void | (() => void)) => {
      const cleanup = effect();
      if (cleanup) harness.cleanups.push(cleanup);
    },
  };
});

import { useGuestbook } from "./useGuestbook";

// Called through a plain alias: this is a test harness, not a component.
const callHook: (open: boolean, client: GuestbookClient) => ReturnType<typeof useGuestbook> = useGuestbook;
let currentClient: GuestbookClient;
let currentOpen = false;

function rerender() {
  harness.refIndex = 0;
  return callHook(currentOpen, currentClient);
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function fakeClient(overrides: Partial<GuestbookClient> = {}): GuestbookClient & { list: ReturnType<typeof vi.fn>; post: ReturnType<typeof vi.fn> } {
  return {
    list: vi.fn(async () => ({ entries: [NOTE_ENTRY], total: 1 })),
    post: vi.fn(async (): Promise<PostResult> => ({ status: "posted", entry: NOTE_ENTRY })),
    ...overrides,
  } as never;
}

beforeEach(() => {
  harness.state = undefined;
  harness.refs = [];
  harness.cleanups = [];
  currentOpen = false;
});

describe("useGuestbook", () => {
  it("does not load until it is opened, then loads once", async () => {
    const client = fakeClient();
    currentClient = client;
    rerender();
    expect(client.list).not.toHaveBeenCalled();
    currentOpen = true;
    rerender();
    rerender();
    await flush();
    expect(client.list).toHaveBeenCalledTimes(1);
    expect(rerender().state).toMatchObject({ load: "ready", entries: [NOTE_ENTRY] });
  });

  it("shows a load error and retries", async () => {
    const list = vi.fn().mockRejectedValueOnce(new Error("down")).mockResolvedValueOnce({ entries: [NOTE_ENTRY], total: 1 });
    currentClient = fakeClient({ list });
    currentOpen = true;
    rerender();
    await flush();
    expect(rerender().state.load).toBe("error");
    rerender().reload();
    expect(rerender().state.load).toBe("loading");
    await flush();
    expect(rerender().state.load).toBe("ready");
  });

  it("drops a load result that arrives after unmount", async () => {
    let resolve: (v: { entries: (typeof NOTE_ENTRY)[]; total: number }) => void = () => undefined;
    currentClient = fakeClient({ list: () => new Promise((r) => (resolve = r)) });
    currentOpen = true;
    rerender();
    harness.cleanups.forEach((c) => c());
    resolve({ entries: [NOTE_ENTRY], total: 1 });
    await flush();
    expect(rerender().state.load).toBe("loading");
  });

  it("posts the active draft: pending first, then the entry on the wall", async () => {
    const client = fakeClient();
    currentClient = client;
    currentOpen = true;
    rerender();
    await flush();
    rerender().dispatch({ type: "openSheet" });
    rerender().dispatch({ type: "setNote", note: "  hello " });
    rerender().submit();
    expect(rerender().state.post).toBe("pending");
    expect(client.post).toHaveBeenCalledWith({ name: "Anonymous", note: "hello", strokes: [] });
    await flush();
    expect(rerender().state).toMatchObject({ post: "idle", sheetOpen: false, note: "", justPostedId: NOTE_ENTRY.id });
  });

  it("does nothing when there is nothing to post or one is already pending", async () => {
    const client = fakeClient();
    currentClient = client;
    rerender().submit();
    expect(client.post).not.toHaveBeenCalled();
    rerender().dispatch({ type: "setNote", note: "hi" });
    rerender().submit();
    rerender().submit();
    expect(client.post).toHaveBeenCalledTimes(1);
    await flush();
  });

  it.each(["rejected", "rate_limited", "already_signed", "failed"] as const)("shows a %s result and keeps the draft", async (status) => {
    currentClient = fakeClient({ post: vi.fn(async (): Promise<PostResult> => ({ status })) });
    rerender().dispatch({ type: "setNote", note: "hi" });
    rerender().submit();
    await flush();
    expect(rerender().state).toMatchObject({ post: status, note: "hi" });
  });

  it("turns a throwing client into a failed post", async () => {
    currentClient = fakeClient({ post: vi.fn().mockRejectedValue(new Error("offline")) });
    rerender().dispatch({ type: "setNote", note: "hi" });
    rerender().submit();
    await flush();
    expect(rerender().state.post).toBe("failed");
  });
});

describe("useGuestbook at the client boundary", () => {
  const bad = { id: "bad", number: 1, name: "x", createdAt: NOTE_ENTRY.createdAt, note: 7, strokes: null };

  it("drops invalid entries from the list instead of keeping them", async () => {
    currentClient = fakeClient({ list: vi.fn(async () => ({ entries: [bad, NOTE_ENTRY], total: 2 }) as never) });
    currentOpen = true;
    rerender();
    await flush();
    expect(rerender().state.entries).toEqual([NOTE_ENTRY]);
  });

  it("keeps the server's total, which may exceed the entries loaded", async () => {
    currentClient = fakeClient({ list: vi.fn(async () => ({ entries: [NOTE_ENTRY], total: 340 })) });
    currentOpen = true;
    rerender();
    await flush();
    expect(rerender().state).toMatchObject({ total: 340, entries: [NOTE_ENTRY] });
  });

  it.each([["missing", undefined], ["negative", -1], ["fractional", 2.5], ["a string", "9"], ["NaN", Number.NaN], ["null", null]])(
    "falls back to the number of valid entries when the total is %s",
    async (_label, total) => {
      currentClient = fakeClient({ list: vi.fn(async () => ({ entries: [bad, NOTE_ENTRY], total }) as never) });
      currentOpen = true;
      rerender();
      await flush();
      expect(rerender().state).toMatchObject({ total: 1, entries: [NOTE_ENTRY] });
    },
  );

  it("a successful post adds one to the total", async () => {
    currentClient = fakeClient({ list: vi.fn(async () => ({ entries: [NOTE_ENTRY], total: 340 })), post: vi.fn(async (): Promise<PostResult> => ({ status: "posted", entry: { ...NOTE_ENTRY, id: "mine" } })) });
    currentOpen = true;
    rerender();
    await flush();
    rerender().dispatch({ type: "setNote", note: "hi" });
    rerender().submit();
    await flush();
    expect(rerender().state.total).toBe(341);
  });

  it("shows a load error when the list is not an array", async () => {
    currentClient = fakeClient({ list: vi.fn(async () => ({}) as never) });
    currentOpen = true;
    rerender();
    await flush();
    expect(rerender().state.load).toBe("error");
  });

  it("turns a posted result with an invalid entry into a failed post and keeps the draft", async () => {
    currentClient = fakeClient({ post: vi.fn(async () => ({ status: "posted", entry: bad }) as never) });
    rerender().dispatch({ type: "setNote", note: "hi" });
    rerender().submit();
    await flush();
    expect(rerender().state).toMatchObject({ post: "failed", note: "hi", entries: [] });
  });

  it("keeps an entry posted before the list resolved", async () => {
    let resolve: (v: { entries: (typeof NOTE_ENTRY)[]; total: number }) => void = () => undefined;
    const posted = { ...NOTE_ENTRY, id: "mine", number: 9 };
    currentClient = fakeClient({
      list: () => new Promise((r) => (resolve = r)),
      post: vi.fn(async (): Promise<PostResult> => ({ status: "posted", entry: posted })),
    });
    currentOpen = true;
    rerender();
    rerender().dispatch({ type: "setNote", note: "hi" });
    rerender().submit();
    await flush();
    resolve({ entries: [NOTE_ENTRY], total: 1 });
    await flush();
    expect(rerender().state.entries.map((e) => e.id)).toEqual(["mine", NOTE_ENTRY.id]);
  });
});
