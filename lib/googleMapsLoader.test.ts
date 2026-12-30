import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MAPS_LOAD_TIMEOUT_MS,
  MapsLoadError,
  buildMapsScriptUrl,
  createBrowserHost,
  createMapsLoader,
  createPin,
  pickApi,
} from "@/lib/googleMapsLoader";
import type { MapsLoaderHost, PinRequest } from "@/lib/googleMapsLoader";
import { FakeElement, fakeDocument } from "@/lib/__fixtures__/fakeDom";
import type { GoogleMap, GoogleMapsApi, MapsLibraryName } from "@/types/googleMaps";
import type { Place } from "@/types/places";

const KEY = "AIzaSy-SECRET key/with+odd&chars=1";

class Ctor {}

class OverlayViewCtor {
  static preventMapHitsFrom(): void {}
}

interface FakeScript {
  src: string;
  onError: () => void;
  removed: boolean;
}

function libraries(overrides: Partial<Record<MapsLibraryName, unknown>> = {}): Record<MapsLibraryName, unknown> {
  return {
    maps: { Map: Ctor, OverlayView: OverlayViewCtor },
    core: { LatLng: Ctor },
    ...overrides,
  };
}

function fakeHost(libs: Record<MapsLibraryName, unknown> = libraries()) {
  const scripts: FakeScript[] = [];
  const globals = new Map<string, () => void>();
  let apiPresent = false;
  const host: MapsLoaderHost = {
    appendScript(src, onError) {
      const script: FakeScript = { src, onError, removed: false };
      scripts.push(script);
      return {
        remove() {
          script.removed = true;
        },
      };
    },
    setGlobal(name, value) {
      if (value === undefined) globals.delete(name);
      else globals.set(name, value);
    },
    hasApi: () => apiPresent,
    importLibrary: vi.fn(async (name: MapsLibraryName) => libs[name]),
    setTimer: (callback, ms) => setTimeout(callback, ms) as unknown as number,
    clearTimer: (handle) => clearTimeout(handle),
  };
  const callbackName = () => {
    const last = scripts.at(-1);
    if (!last) throw new Error("no script");
    return new URL(last.src).searchParams.get("callback")!;
  };
  return {
    host,
    scripts,
    globals,
    /** What Google does when the script has loaded. */
    scriptLoaded: () => {
      apiPresent = true;
      globals.get(callbackName())!();
    },
    authFailure: () => globals.get("gm_authFailure")!(),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("buildMapsScriptUrl", () => {
  it("targets the Maps JS API over https with async loading and a callback", () => {
    const url = new URL(buildMapsScriptUrl("abc"));
    expect(url.origin).toBe("https://maps.googleapis.com");
    expect(url.pathname).toBe("/maps/api/js");
    expect(url.searchParams.get("key")).toBe("abc");
    expect(url.searchParams.get("loading")).toBe("async");
    expect(url.searchParams.get("callback")).toBeTruthy();
  });

  it("URL-encodes the key so it cannot add or alter parameters", () => {
    const raw = buildMapsScriptUrl(KEY);
    const url = new URL(raw);
    expect(url.searchParams.get("key")).toBe(KEY);
    expect([...url.searchParams.keys()].sort()).toEqual(["callback", "key", "loading"]);
    expect(raw).not.toContain(" ");
  });

  it("uses the callback name it is given", () => {
    expect(new URL(buildMapsScriptUrl("k", "cb_1")).searchParams.get("callback")).toBe("cb_1");
  });
});

describe("createMapsLoader", () => {
  it("adds no script until load is called", () => {
    const fake = fakeHost();
    createMapsLoader(fake.host);
    createMapsLoader(fake.host).onAuthFailure(() => undefined);
    expect(fake.scripts).toHaveLength(0);
    expect(fake.globals.size).toBe(0);
  });

  it("adds the script on the first load, with the key in its URL", () => {
    const fake = fakeHost();
    const loader = createMapsLoader(fake.host);
    void loader.load(KEY);
    expect(fake.scripts).toHaveLength(1);
    expect(new URL(fake.scripts[0]!.src).searchParams.get("key")).toBe(KEY);
  });

  it("shares one script and one promise between concurrent and repeated calls", async () => {
    const fake = fakeHost();
    const loader = createMapsLoader(fake.host);
    const first = loader.load(KEY);
    const second = loader.load(KEY);
    expect(second).toBe(first);
    fake.scriptLoaded();
    const api = await first;
    expect(await loader.load(KEY)).toBe(api);
    expect(fake.scripts).toHaveLength(1);
  });

  it("resolves with the three constructors picked from the two libraries", async () => {
    const fake = fakeHost();
    const loader = createMapsLoader(fake.host);
    const promise = loader.load(KEY);
    fake.scriptLoaded();
    const api = await promise;
    expect(Object.keys(api).sort()).toEqual(["LatLng", "Map", "OverlayView"]);
    expect(fake.host.importLibrary).toHaveBeenCalledTimes(2);
    expect(vi.mocked(fake.host.importLibrary).mock.calls.map(([name]) => name).sort()).toEqual(["core", "maps"]);
  });

  it("removes its callback global once the script has loaded", async () => {
    const fake = fakeHost();
    const loader = createMapsLoader(fake.host);
    const promise = loader.load(KEY);
    const name = new URL(fake.scripts[0]!.src).searchParams.get("callback")!;
    expect(fake.globals.has(name)).toBe(true);
    fake.scriptLoaded();
    await promise;
    expect(fake.globals.has(name)).toBe(false);
  });

  describe("failures", () => {
    it("rejects with reason script when the tag errors, and removes the tag", async () => {
      const fake = fakeHost();
      const loader = createMapsLoader(fake.host);
      const promise = loader.load(KEY);
      fake.scripts[0]!.onError();
      await expect(promise).rejects.toMatchObject({ name: "MapsLoadError", reason: "script" });
      await expect(promise).rejects.toBeInstanceOf(MapsLoadError);
      expect(fake.scripts[0]!.removed).toBe(true);
    });

    it("rejects with reason timeout after MAPS_LOAD_TIMEOUT_MS, and removes the tag", async () => {
      const fake = fakeHost();
      const loader = createMapsLoader(fake.host);
      const promise = loader.load(KEY);
      const settled = vi.fn();
      promise.catch(settled);
      await vi.advanceTimersByTimeAsync(MAPS_LOAD_TIMEOUT_MS - 1);
      expect(settled).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      await expect(promise).rejects.toMatchObject({ reason: "timeout" });
      expect(fake.scripts[0]!.removed).toBe(true);
    });

    it("honours a custom timeout", async () => {
      const fake = fakeHost();
      const promise = createMapsLoader(fake.host, 50).load(KEY);
      const assertion = expect(promise).rejects.toMatchObject({ reason: "timeout" });
      await vi.advanceTimersByTimeAsync(50);
      await assertion;
    });

    it("does not time out once the script has loaded", async () => {
      const fake = fakeHost();
      const loader = createMapsLoader(fake.host);
      const promise = loader.load(KEY);
      fake.scriptLoaded();
      await promise;
      await vi.advanceTimersByTimeAsync(MAPS_LOAD_TIMEOUT_MS * 2);
      expect(await loader.load(KEY)).toBeTruthy();
      expect(fake.scripts[0]!.removed).toBe(false);
    });

    it.each([
      ["Map", { maps: { OverlayView: OverlayViewCtor } }],
      ["OverlayView", { maps: { Map: Ctor } }],
      ["preventMapHitsFrom", { maps: { Map: Ctor, OverlayView: Ctor } }],
      ["LatLng", { core: {} }],
    ])("rejects with reason api when %s is missing", async (name, libs) => {
      const fake = fakeHost(libraries(libs));
      const promise = createMapsLoader(fake.host).load(KEY);
      fake.scriptLoaded();
      await expect(promise).rejects.toMatchObject({ reason: "api" });
      await expect(promise).rejects.toThrow(name);
    });

    it("rejects with reason api when importLibrary itself rejects", async () => {
      const fake = fakeHost();
      vi.mocked(fake.host.importLibrary).mockRejectedValue(new Error(`boom with ${KEY}`));
      const promise = createMapsLoader(fake.host).load(KEY);
      fake.scriptLoaded();
      await expect(promise).rejects.toMatchObject({ name: "MapsLoadError", reason: "api" });
      await promise.catch((error: Error) => expect(error.message).not.toContain("SECRET"));
    });

    it("can be retried after a script error: a fresh tag, and success this time", async () => {
      const fake = fakeHost();
      const loader = createMapsLoader(fake.host);
      const first = loader.load(KEY);
      fake.scripts[0]!.onError();
      await expect(first).rejects.toBeInstanceOf(MapsLoadError);

      const second = loader.load(KEY);
      expect(second).not.toBe(first);
      expect(fake.scripts).toHaveLength(2);
      expect(fake.scripts[0]!.removed).toBe(true);
      expect(fake.scripts[1]!.removed).toBe(false);
      fake.scriptLoaded();
      await expect(second).resolves.toBeTruthy();
    });

    it("can be retried after a timeout, and the timed-out tag does not stay behind", async () => {
      const fake = fakeHost();
      const loader = createMapsLoader(fake.host);
      const first = loader.load(KEY);
      const assertion = expect(first).rejects.toMatchObject({ reason: "timeout" });
      await vi.advanceTimersByTimeAsync(MAPS_LOAD_TIMEOUT_MS);
      await assertion;
      void loader.load(KEY);
      expect(fake.scripts).toHaveLength(2);
      expect(fake.scripts.filter((s) => !s.removed)).toHaveLength(1);
    });

    it("can be retried after a missing-API failure", async () => {
      const fake = fakeHost(libraries({ maps: {} }));
      const loader = createMapsLoader(fake.host);
      const first = loader.load(KEY);
      fake.scriptLoaded();
      await expect(first).rejects.toMatchObject({ reason: "api" });
      const second = loader.load(KEY);
      expect(second).not.toBe(first);
      await second.catch(() => undefined);
    });

    it("a retry after an api failure reuses the loaded script: still one tag", async () => {
      const fake = fakeHost(libraries({ maps: {} }));
      const loader = createMapsLoader(fake.host);
      const first = loader.load(KEY);
      fake.scriptLoaded();
      await first.catch(() => undefined);
      expect(fake.scripts[0]!.removed).toBe(false);
      const second = loader.load(KEY);
      await second.catch(() => undefined);
      expect(fake.scripts).toHaveLength(1);
    });

    it("a retry after an api failure succeeds once the libraries are fixed, without a new tag", async () => {
      const libs = libraries({ maps: {} });
      const fake = fakeHost(libs);
      const loader = createMapsLoader(fake.host);
      const first = loader.load(KEY);
      fake.scriptLoaded();
      await first.catch(() => undefined);
      libs.maps = { Map: Ctor, OverlayView: OverlayViewCtor };
      await expect(loader.load(KEY)).resolves.toBeTruthy();
      expect(fake.scripts).toHaveLength(1);
    });

    it("leaves a no-op callback after a timeout, so a late script run does not throw", async () => {
      const fake = fakeHost();
      const loader = createMapsLoader(fake.host);
      const first = loader.load(KEY);
      const assertion = expect(first).rejects.toMatchObject({ reason: "timeout" });
      await vi.advanceTimersByTimeAsync(MAPS_LOAD_TIMEOUT_MS);
      await assertion;
      expect(fake.globals.get("__ruddraMapsLoaded")).toBeTypeOf("function");
      expect(() => fake.scriptLoaded()).not.toThrow();
    });

    it("a late script load after a timeout makes Retry import the libraries instead of adding a second tag", async () => {
      const fake = fakeHost();
      const loader = createMapsLoader(fake.host);
      const first = loader.load(KEY);
      const assertion = expect(first).rejects.toMatchObject({ reason: "timeout" });
      await vi.advanceTimersByTimeAsync(MAPS_LOAD_TIMEOUT_MS);
      await assertion;
      fake.scriptLoaded(); // the removed tag's script runs after all
      await expect(loader.load(KEY)).resolves.toBeTruthy();
      expect(fake.scripts).toHaveLength(1);
    });

    it.each([
      ["script error", async (fake: ReturnType<typeof fakeHost>) => fake.scripts[0]!.onError()],
      [
        "timeout",
        async () => {
          await vi.advanceTimersByTimeAsync(MAPS_LOAD_TIMEOUT_MS);
        },
      ],
      ["auth failure", async (fake: ReturnType<typeof fakeHost>) => fake.authFailure()],
      ["missing api", async (fake: ReturnType<typeof fakeHost>) => fake.scriptLoaded()],
    ])("never puts the key in the error message: %s", async (_label, trigger) => {
      const fake = fakeHost(_label === "missing api" ? libraries({ core: {} }) : libraries());
      const promise = createMapsLoader(fake.host).load(KEY);
      const caught = promise.then(
        () => {
          throw new Error("should have rejected");
        },
        (error: MapsLoadError) => error,
      );
      await trigger(fake);
      await vi.advanceTimersByTimeAsync(0);
      const error = await caught;
      expect(error).toBeInstanceOf(MapsLoadError);
      expect(error.message).not.toContain(KEY);
      expect(error.message).not.toContain("SECRET");
      expect(String(error.stack ?? "")).not.toContain("SECRET");
    });
  });

  describe("auth failure hook", () => {
    it("installs gm_authFailure only when loading starts", () => {
      const fake = fakeHost();
      const loader = createMapsLoader(fake.host);
      expect(fake.globals.has("gm_authFailure")).toBe(false);
      void loader.load(KEY);
      expect(fake.globals.has("gm_authFailure")).toBe(true);
    });

    it("rejects a load that is still pending with reason auth and removes the tag", async () => {
      const fake = fakeHost();
      const loader = createMapsLoader(fake.host);
      const promise = loader.load(KEY);
      fake.authFailure();
      await expect(promise).rejects.toMatchObject({ reason: "auth" });
      expect(fake.scripts[0]!.removed).toBe(true);
    });

    it("notifies listeners when Google rejects the key after load resolved, until unsubscribed", async () => {
      const fake = fakeHost();
      const loader = createMapsLoader(fake.host);
      const kept = vi.fn();
      const dropped = vi.fn();
      loader.onAuthFailure(kept);
      loader.onAuthFailure(dropped)();
      const promise = loader.load(KEY);
      fake.scriptLoaded();
      await promise;
      fake.authFailure();
      expect(kept).toHaveBeenCalledTimes(1);
      expect(dropped).not.toHaveBeenCalled();
    });

    it("keeps rejecting later loads with reason auth and adds no further tag", async () => {
      const fake = fakeHost();
      const loader = createMapsLoader(fake.host);
      const first = loader.load(KEY);
      fake.authFailure();
      await first.catch(() => undefined);
      await expect(loader.load(KEY)).rejects.toMatchObject({ reason: "auth" });
      expect(fake.scripts).toHaveLength(1);
    });
  });
});

describe("MapsLoadError", () => {
  it("carries its reason and is an Error", () => {
    const error = new MapsLoadError("timeout", "slow");
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("MapsLoadError");
    expect(error.reason).toBe("timeout");
  });
});

describe("pickApi", () => {
  it("rejects non-objects and non-constructors with MapsLoadError", () => {
    expect(() => pickApi(undefined, undefined)).toThrow(MapsLoadError);
    expect(() => pickApi({ Map: "nope", OverlayView: OverlayViewCtor }, { LatLng: Ctor })).toThrow(MapsLoadError);
    expect(() => pickApi(null, null)).toThrow(MapsLoadError);
  });
});

/** A stand-in for google.maps.OverlayView: setMap(map) calls onAdd then draw; setMap(null) calls onRemove. */
function overlayFixture(options: { projection?: { x: number; y: number } | null; panes?: boolean } = {}) {
  const pane = new FakeElement("div");
  const project = vi.fn(() => (options.projection === undefined ? { x: 100.4, y: 200.6 } : options.projection));
  const preventMapHitsFrom = vi.fn();
  const setMapCalls: unknown[] = [];

  class FakeOverlayView {
    static preventMapHitsFrom = preventMapHitsFrom;
    setMap(map: unknown): void {
      setMapCalls.push(map);
      const self = this as unknown as { onAdd(): void; draw(): void; onRemove(): void };
      if (map) {
        self.onAdd();
        self.draw();
      } else {
        self.onRemove();
      }
    }
    getPanes() {
      return options.panes === false ? null : { overlayMouseTarget: pane as unknown as HTMLElement };
    }
    getProjection() {
      return options.projection === null ? null : { fromLatLngToDivPixel: project as (latLng: unknown) => unknown };
    }
  }
  class LatLng {
    constructor(
      readonly latitude: number,
      readonly longitude: number,
    ) {}
  }
  const api = { Map: Ctor, OverlayView: FakeOverlayView, LatLng } as unknown as GoogleMapsApi;
  return { api, pane, project, preventMapHitsFrom, setMapCalls };
}

describe("createPin", () => {
  const place: Place = { id: "a", name: "A", category: "school", city: "C", lat: 1, lng: 2, role: "r", period: "p", precision: "campus", logo: "/phone/linkedin/uwaterloo.png" };

  function pinFixture(overlayOptions: Parameters<typeof overlayFixture>[0] = {}, selected = false) {
    const overlay = overlayFixture(overlayOptions);
    const map = { id: "map" } as unknown as GoogleMap;
    const onClick = vi.fn();
    const onError = vi.fn();
    const request: PinRequest = { api: overlay.api, map, place, title: "A, School", selected, document: fakeDocument(), onClick, onError };
    return { ...overlay, map, onClick, onError, request };
  }

  it("adds one named button to the overlay mouse-target pane", () => {
    const f = pinFixture();
    createPin(f.request);
    expect(f.setMapCalls).toEqual([f.map]);
    expect(f.pane.children).toHaveLength(1);
    const pin = f.pane.children[0]!;
    expect(pin.tag).toBe("button");
    expect(pin.getAttribute("aria-label")).toBe("A, School");
  });

  it("projects the place's own coordinate", () => {
    const f = pinFixture();
    createPin(f.request);
    expect(f.project).toHaveBeenCalledWith(expect.objectContaining({ latitude: 1, longitude: 2 }));
  });

  it("draws with the tail tip on the projected point", () => {
    const f = pinFixture();
    createPin(f.request);
    const pin = f.pane.children[0]!;
    // Tip is the bottom centre of the 28x34 box: 100.4 - 14 and 200.6 - 34, in whole pixels.
    expect(pin.style.left).toBe("86px");
    expect(pin.style.top).toBe("167px");
  });

  it("waits for a projection instead of throwing", () => {
    const f = pinFixture({ projection: null });
    expect(() => createPin(f.request)).not.toThrow();
    expect(f.pane.children[0]!.style.left).toBeUndefined();
    expect(f.onError).not.toHaveBeenCalled();
  });

  it("keeps a pin click away from the map, using the documented static method", () => {
    const f = pinFixture();
    createPin(f.request);
    expect(f.preventMapHitsFrom).toHaveBeenCalledWith(f.pane.children[0]);
  });

  it("calls onClick when the pin is clicked", () => {
    const f = pinFixture();
    createPin(f.request);
    f.pane.children[0]!.dispatch("click");
    expect(f.onClick).toHaveBeenCalledTimes(1);
  });

  it("reports a missing pane through onError and does not throw", () => {
    const f = pinFixture({ panes: false });
    expect(() => createPin(f.request)).not.toThrow();
    expect(f.onError).toHaveBeenCalledTimes(1);
    expect(f.onError.mock.calls[0]![0]).toBeInstanceOf(MapsLoadError);
    expect(f.pane.children).toHaveLength(0);
  });

  it("starts selected when asked, and setSelected updates the same element", () => {
    const f = pinFixture({}, true);
    const handle = createPin(f.request);
    const pin = f.pane.children[0]!;
    expect(pin.getAttribute("data-selected")).toBe("true");
    handle.setSelected(false);
    expect(pin.getAttribute("data-selected")).toBe("false");
    expect(f.pane.children).toHaveLength(1);
  });

  it("removes the element, the click listener and the overlay's map", () => {
    const f = pinFixture();
    const handle = createPin(f.request);
    const pin = f.pane.children[0]!;
    handle.remove();
    expect(f.setMapCalls.at(-1)).toBeNull();
    expect(f.pane.children).toHaveLength(0);
    expect(pin.listenerCount("click")).toBe(0);
    pin.dispatch("click");
    expect(f.onClick).not.toHaveBeenCalled();
  });

  it("leaves no duplicate when pins are created, removed and created again", () => {
    const f = pinFixture();
    createPin(f.request).remove();
    createPin(f.request);
    expect(f.pane.children).toHaveLength(1);
  });
});

describe("createBrowserHost", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function stubWindow(maps: unknown): void {
    vi.stubGlobal("window", { google: { maps }, setTimeout, clearTimeout });
  }

  it("hasApi is false until Google's importLibrary exists", () => {
    stubWindow(undefined);
    expect(createBrowserHost().hasApi()).toBe(false);
    stubWindow({});
    expect(createBrowserHost().hasApi()).toBe(false);
    stubWindow({ importLibrary: () => Promise.resolve({}) });
    expect(createBrowserHost().hasApi()).toBe(true);
  });

  it("calls importLibrary on Google's namespace, not detached from it", async () => {
    const maps = {
      importLibrary(this: unknown, name: string) {
        return this === maps ? Promise.resolve(`ok:${name}`) : Promise.reject(new Error("detached call"));
      },
    };
    stubWindow(maps);
    await expect(createBrowserHost().importLibrary("maps")).resolves.toBe("ok:maps");
  });

  it("rejects with reason api when importLibrary is missing", async () => {
    stubWindow({});
    await expect(createBrowserHost().importLibrary("maps")).rejects.toMatchObject({ reason: "api" });
  });
});
