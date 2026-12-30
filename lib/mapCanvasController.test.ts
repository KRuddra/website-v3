import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAPS_LOAD_TIMEOUT_MS, MapsLoadError, createMapsLoader } from "@/lib/googleMapsLoader";
import type { MapsLoaderHost } from "@/lib/googleMapsLoader";
import { createMapCanvasController } from "@/lib/mapCanvasController";
import type { AttachedMap, CanvasEnvironment, CanvasEvents } from "@/lib/mapCanvasController";
import type { GoogleMap, GoogleMapsApi, MapsLibraryName } from "@/types/googleMaps";

const KEY = "AIzaSy-SECRET key/with+odd&chars=1";
const API = {} as GoogleMapsApi;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

/** A map that records its listeners and lets a test fire an event. */
function fakeMap() {
  const handlers = new Map<string, Set<() => void>>();
  const map = {
    addListener(name: string, handler: () => void) {
      const set = handlers.get(name) ?? new Set();
      handlers.set(name, set);
      set.add(handler);
      return { remove: () => set.delete(handler) };
    },
  } as unknown as GoogleMap;
  return {
    map,
    fire: (name: string) => [...(handlers.get(name) ?? [])].forEach((handler) => handler()),
    count: (name: string) => handlers.get(name)?.size ?? 0,
  };
}

/** Mirrors MapCanvas's page-wide session: one map, and a flag that records whether it ever went idle. */
function fakeSession() {
  const fake = fakeMap();
  const session = { idled: false, attached: 0, detached: 0 };
  fake.map.addListener("idle", () => {
    session.idled = true;
  });
  const attach = (): AttachedMap => {
    session.attached += 1;
    return { map: fake.map, ready: session.idled, detach: () => (session.detached += 1) };
  };
  return { ...fake, session, attach };
}

function setup(overrides: Partial<CanvasEnvironment> = {}, attach: () => AttachedMap = fakeSession().attach) {
  const authListeners = new Set<() => void>();
  const logs: string[] = [];
  const env: CanvasEnvironment = {
    apiKey: KEY,
    timeoutMs: MAPS_LOAD_TIMEOUT_MS,
    loadApi: () => Promise.resolve(API),
    onAuthFailure: (listener) => {
      authListeners.add(listener);
      return () => authListeners.delete(listener);
    },
    attach,
    setTimer: (callback, ms) => setTimeout(callback, ms) as unknown as number,
    clearTimer: (handle) => clearTimeout(handle),
    logError: (message) => logs.push(message),
    ...overrides,
  };
  const events = {
    onStatus: vi.fn<CanvasEvents["onStatus"]>(),
    onClearSelection: vi.fn(),
    onAttached: vi.fn<CanvasEvents["onAttached"]>(),
  };
  const controller = createMapCanvasController(env, events);
  return { controller, events, logs, authFailure: () => authListeners.forEach((l) => l()), authListeners };
}

async function settle(): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
}

describe("map canvas controller", () => {
  it("reports ready on the first idle, once, and tells the canvas the map is attached", async () => {
    const s = fakeSession();
    const t = setup({}, s.attach);
    t.controller.start();
    await settle();
    expect(t.events.onAttached).toHaveBeenCalledWith(API, s.map);
    expect(t.events.onStatus).not.toHaveBeenCalled();
    s.fire("idle");
    s.fire("idle");
    expect(t.events.onStatus.mock.calls).toEqual([["ready"]]);
  });

  it("forwards map clicks as clear-selection", async () => {
    const s = fakeSession();
    const t = setup({}, s.attach);
    t.controller.start();
    await settle();
    s.fire("click");
    expect(t.events.onClearSelection).toHaveBeenCalledTimes(1);
  });

  it("reports ready at once for a map that has already gone idle", async () => {
    const s = fakeSession();
    s.fire("idle");
    const t = setup({}, s.attach);
    t.controller.start();
    await settle();
    expect(t.events.onStatus.mock.calls).toEqual([["ready"]]);
  });

  it("reports failed with reason timeout when idle never fires, and not before the timeout", async () => {
    const s = fakeSession();
    const t = setup({}, s.attach);
    t.controller.start();
    await vi.advanceTimersByTimeAsync(MAPS_LOAD_TIMEOUT_MS - 1);
    expect(t.events.onStatus).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(t.events.onStatus.mock.calls).toEqual([["failed", "timeout"]]);
    expect(t.logs).toEqual(["Google Maps unavailable (timeout)"]);
  });

  it("clears the watchdog when idle fires, so no failure follows later", async () => {
    const s = fakeSession();
    const t = setup({}, s.attach);
    t.controller.start();
    await settle();
    s.fire("idle");
    await vi.advanceTimersByTimeAsync(MAPS_LOAD_TIMEOUT_MS * 2);
    expect(t.events.onStatus.mock.calls).toEqual([["ready"]]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("clears the watchdog on stop", async () => {
    const t = setup();
    t.controller.start();
    await settle();
    expect(vi.getTimerCount()).toBe(1);
    t.controller.stop();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("stays failed when an auth failure is followed by idle", async () => {
    const s = fakeSession();
    const t = setup({}, s.attach);
    t.controller.start();
    await settle();
    t.authFailure();
    s.fire("idle");
    expect(t.events.onStatus.mock.calls).toEqual([["failed", "auth"]]);
  });

  it("stays failed when the load itself fails, and reports only the first failure", async () => {
    const t = setup({ loadApi: () => Promise.reject(new MapsLoadError("script", "no")) });
    t.controller.start();
    await settle();
    t.authFailure();
    t.controller.fail(new Error("later"));
    expect(t.events.onStatus.mock.calls).toEqual([["failed", "script"]]);
  });

  it("can fail after it was ready (a late auth rejection), once", async () => {
    const s = fakeSession();
    const t = setup({}, s.attach);
    t.controller.start();
    await settle();
    s.fire("idle");
    t.authFailure();
    t.authFailure();
    expect(t.events.onStatus.mock.calls).toEqual([["ready"], ["failed", "auth"]]);
  });

  it("reports nothing when closed while loading, even if the load and idle land later", async () => {
    let resolveLoad: (api: GoogleMapsApi) => void = () => undefined;
    const s = fakeSession();
    const t = setup({ loadApi: () => new Promise((resolve) => (resolveLoad = resolve)) }, s.attach);
    t.controller.start();
    t.controller.stop();
    resolveLoad(API);
    await settle();
    s.fire("idle");
    t.authFailure();
    await vi.advanceTimersByTimeAsync(MAPS_LOAD_TIMEOUT_MS * 2);
    expect(t.events.onStatus).not.toHaveBeenCalled();
    expect(t.events.onAttached).not.toHaveBeenCalled();
    expect(s.session.attached).toBe(0);
    expect(t.logs).toEqual([]);
  });

  it("reports nothing when closed after attach but before idle, and detaches and unsubscribes", async () => {
    const s = fakeSession();
    const t = setup({}, s.attach);
    t.controller.start();
    await settle();
    t.controller.stop();
    t.controller.stop();
    s.fire("idle");
    s.fire("click");
    await vi.advanceTimersByTimeAsync(MAPS_LOAD_TIMEOUT_MS * 2);
    expect(t.events.onStatus).not.toHaveBeenCalled();
    expect(t.events.onClearSelection).not.toHaveBeenCalled();
    expect(s.session.detached).toBe(1);
    expect(t.authListeners.size).toBe(0);
    expect(s.count("click")).toBe(0);
  });

  it("ignores a failure raised from outside after stop", async () => {
    const t = setup();
    t.controller.start();
    await settle();
    t.controller.stop();
    t.controller.fail(new Error("pin"));
    expect(t.events.onStatus).not.toHaveBeenCalled();
  });

  it("retry after a post-load failure reaches ready: a new controller on the same page-wide map", async () => {
    const s = fakeSession();
    const first = setup({}, s.attach);
    first.controller.start();
    await vi.advanceTimersByTimeAsync(MAPS_LOAD_TIMEOUT_MS);
    expect(first.events.onStatus.mock.calls).toEqual([["failed", "timeout"]]);
    first.controller.stop(); // the screen remounts the canvas on Retry

    const second = setup({}, s.attach);
    second.controller.start();
    await settle();
    expect(second.events.onStatus).not.toHaveBeenCalled(); // the map never went idle, so it is not ready yet
    s.fire("idle");
    expect(second.events.onStatus.mock.calls).toEqual([["ready"]]);
  });

  it("a map that went idle while no screen was open is ready when the next mount attaches", async () => {
    const s = fakeSession();
    const first = setup({}, s.attach);
    first.controller.start();
    await settle();
    first.controller.stop();
    s.fire("idle"); // no mount is listening, but the page-wide session records it
    const second = setup({}, s.attach);
    second.controller.start();
    await settle();
    expect(second.events.onStatus.mock.calls).toEqual([["ready"]]);
  });

  describe("logging", () => {
    it("logs the name and message of an unexpected error, with the key scrubbed", async () => {
      const t = setup({
        attach: () => {
          throw new TypeError(`bad ${KEY} and ${encodeURIComponent(KEY)}`);
        },
      });
      t.controller.start();
      await settle();
      expect(t.events.onStatus.mock.calls).toEqual([["failed", "unexpected"]]);
      expect(t.logs).toEqual(["Google Maps unavailable (unexpected)", "TypeError: bad [key] and [key]"]);
    });

    it("logs a non-Error throw as scrubbed text", async () => {
      const t = setup({
        attach: () => {
          throw `plain ${KEY}`;
        },
      });
      t.controller.start();
      await settle();
      expect(t.logs.at(-1)).toBe("plain [key]");
    });

    it("logs only the reason for a MapsLoadError", async () => {
      const t = setup({ loadApi: () => Promise.reject(new MapsLoadError("api", "The Google Maps API is missing Map.")) });
      t.controller.start();
      await settle();
      expect(t.logs).toEqual(["Google Maps unavailable (api)"]);
    });
  });
});

/** The real loader on a fake browser, driven through every way it can fail. */
function loaderHost(libs: Record<MapsLibraryName, unknown>) {
  const scripts: { src: string; onError: () => void }[] = [];
  const globals = new Map<string, () => void>();
  let present = false;
  const host: MapsLoaderHost = {
    appendScript(src, onError) {
      scripts.push({ src, onError });
      return { remove: () => undefined };
    },
    setGlobal: (name, value) => (value === undefined ? globals.delete(name) : globals.set(name, value)),
    hasApi: () => present,
    importLibrary: async (name) => libs[name],
    setTimer: (callback, ms) => setTimeout(callback, ms) as unknown as number,
    clearTimer: (handle) => clearTimeout(handle),
  };
  return {
    host,
    scripts,
    scriptLoaded: () => {
      present = true;
      globals.get("__ruddraMapsLoaded")?.();
    },
    authFailure: () => globals.get("gm_authFailure")?.(),
  };
}

type LoaderHost = ReturnType<typeof loaderHost>;
const GOOD = { maps: { Map: class {} }, marker: { Marker: class {}, AdvancedMarkerElement: class {} }, core: { Size: class {}, Point: class {} } };

describe("the API key never leaks through any loader failure path", () => {
  const paths: [string, Record<MapsLibraryName, unknown>, (h: LoaderHost) => Promise<void>][] = [
    ["script error", GOOD, async (h) => h.scripts[0]!.onError()],
    ["timeout", GOOD, async () => void (await vi.advanceTimersByTimeAsync(MAPS_LOAD_TIMEOUT_MS))],
    ["auth failure while loading", GOOD, async (h) => h.authFailure()],
    ["missing api member", { ...GOOD, core: {} }, async (h) => h.scriptLoaded()],
    ["importLibrary rejects with the key in its message", GOOD, async (h) => h.scriptLoaded()],
  ];

  it.each(paths)("%s", async (label, libs, trigger) => {
    const h = loaderHost(libs);
    if (label.startsWith("importLibrary")) h.host.importLibrary = () => Promise.reject(new Error(`boom ${KEY}`));
    const loader = createMapsLoader(h.host);
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const t = setup({
      loadApi: () => loader.load(KEY),
      onAuthFailure: loader.onAuthFailure,
      logError: (message) => console.error(message),
    });
    const caught = loader.load(KEY).catch((error: unknown) => error);
    t.controller.start();
    await trigger(h);
    await settle();

    const error = await caught;
    expect(error).toBeInstanceOf(MapsLoadError);
    const failure = error as MapsLoadError;
    expect(failure.message).not.toContain(KEY);
    expect(failure.message).not.toContain("SECRET");
    expect(t.events.onStatus).toHaveBeenCalledWith("failed", failure.reason);
    expect(consoleError.mock.calls.length).toBeGreaterThan(0);
    for (const arg of consoleError.mock.calls.flat()) {
      expect(String(arg)).not.toContain(KEY);
      expect(String(arg)).not.toContain("SECRET");
    }
    consoleError.mockRestore();
  });
});
