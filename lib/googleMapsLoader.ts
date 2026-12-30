import { buildPinElement, pinOrigin, setPinSelected } from "@/lib/placePins";
import type { GoogleMap, GoogleMapsApi, MapsLibraryName } from "@/types/googleMaps";
import type { Place } from "@/types/places";

export type MapsLoadReason = "script" | "auth" | "timeout" | "api";

/** Raised when the Google Maps script cannot be used. The message never contains the API key. */
export class MapsLoadError extends Error {
  readonly reason: MapsLoadReason;

  constructor(reason: MapsLoadReason, message: string) {
    super(message);
    this.name = "MapsLoadError";
    this.reason = reason;
  }
}

/** A blocked or offline script ends in the failure state after this long, not a permanent spinner. */
export const MAPS_LOAD_TIMEOUT_MS = 10_000;

const SCRIPT_ORIGIN = "https://maps.googleapis.com/maps/api/js";
const CALLBACK_NAME = "__ruddraMapsLoaded";
const AUTH_FAILURE_NAME = "gm_authFailure";

/** `loading=async` is Google's recommended mode; libraries are then imported with `importLibrary`. */
export function buildMapsScriptUrl(apiKey: string, callbackName: string = CALLBACK_NAME): string {
  const params = new URLSearchParams({ key: apiKey, loading: "async", callback: callbackName });
  return `${SCRIPT_ORIGIN}?${params.toString()}`;
}

/** The browser, as the loader needs it: injected so the loader can be tested without a DOM. */
export interface MapsLoaderHost {
  /** Adds the script tag. `onError` runs if the browser cannot fetch or run it. */
  appendScript(src: string, onError: () => void): { remove(): void };
  /** Sets (or, with undefined, deletes) a global such as the load callback. */
  setGlobal(name: string, value: (() => void) | undefined): void;
  /** True once the Google script has run, even if an earlier load attempt gave up waiting for it. */
  hasApi(): boolean;
  importLibrary(name: MapsLibraryName): Promise<unknown>;
  setTimer(callback: () => void, ms: number): number;
  clearTimer(handle: number): void;
}

type GoogleWindow = Window &
  typeof globalThis & {
    google?: { maps?: { importLibrary?: (name: string) => Promise<unknown> } };
  };

/** The real browser. Only called once the Maps screen has been opened with a key. */
export function createBrowserHost(): MapsLoaderHost {
  const win = window as GoogleWindow;
  return {
    appendScript(src, onError) {
      const script = document.createElement("script");
      script.src = src;
      script.async = true;
      script.onerror = onError;
      document.head.appendChild(script);
      return { remove: () => script.remove() };
    },
    setGlobal(name, value) {
      // Window has no index signature; Google looks these names up on the global object.
      const globals = win as unknown as Record<string, unknown>;
      if (value === undefined) delete globals[name];
      else globals[name] = value;
    },
    hasApi() {
      return typeof win.google?.maps?.importLibrary === "function";
    },
    importLibrary(name) {
      const maps = win.google?.maps;
      // Called on the object, not through a detached variable, so `this` is Google's namespace.
      if (typeof maps?.importLibrary !== "function") {
        return Promise.reject(new MapsLoadError("api", "The Google Maps API did not provide importLibrary."));
      }
      return maps.importLibrary(name);
    },
    setTimer: (callback, ms) => win.setTimeout(callback, ms),
    clearTimer: (handle) => win.clearTimeout(handle),
  };
}

function isConstructor(value: unknown): boolean {
  return typeof value === "function";
}

function member(library: unknown, name: string): unknown {
  // A library is an object; a class (OverlayView) is a function whose statics are members too.
  if ((typeof library !== "object" && typeof library !== "function") || library === null) return undefined;
  return (library as Record<string, unknown>)[name];
}

/** Picks the three constructors out of the two libraries; anything missing is a load failure. */
export function pickApi(maps: unknown, core: unknown): GoogleMapsApi {
  const picked = {
    Map: member(maps, "Map"),
    OverlayView: member(maps, "OverlayView"),
    LatLng: member(core, "LatLng"),
  };
  for (const [name, value] of Object.entries(picked)) {
    if (!isConstructor(value)) throw new MapsLoadError("api", `The Google Maps API is missing ${name}.`);
  }
  // The pin overlay relies on this static method to keep a pin click away from the map's own click.
  if (typeof member(picked.OverlayView, "preventMapHitsFrom") !== "function") {
    throw new MapsLoadError("api", "The Google Maps API is missing OverlayView.preventMapHitsFrom.");
  }
  // Each member was just checked to be a constructor; their exact shape is the hand-written GoogleMapsApi.
  return picked as unknown as GoogleMapsApi;
}

async function importApi(host: MapsLoaderHost): Promise<GoogleMapsApi> {
  const [maps, core] = await Promise.all([host.importLibrary("maps"), host.importLibrary("core")]);
  return pickApi(maps, core);
}

export interface MapsLoader {
  /** One script tag per page: later calls share the first call's promise. A failure clears it so a retry starts afresh. */
  load(apiKey: string): Promise<GoogleMapsApi>;
  /** Called when Google reports a rejected key, even after `load` resolved. Returns the unsubscribe. */
  onAuthFailure(listener: () => void): () => void;
}

export function createMapsLoader(host: MapsLoaderHost, timeoutMs: number = MAPS_LOAD_TIMEOUT_MS): MapsLoader {
  let pending: Promise<GoogleMapsApi> | null = null;
  let rejectPending: ((error: MapsLoadError) => void) | null = null;
  // A rejected key stays rejected until the page is reloaded: loading the script twice is not allowed.
  let authFailed = false;
  const listeners = new Set<() => void>();

  function handleAuthFailure(): void {
    authFailed = true;
    rejectPending?.(new MapsLoadError("auth", "Google rejected the Maps API key."));
    for (const listener of [...listeners]) listener();
  }

  function start(apiKey: string): Promise<GoogleMapsApi> {
    return new Promise<GoogleMapsApi>((resolve, reject) => {
      let script: { remove(): void } | null = null;
      let timer = 0;

      function finish(): void {
        host.clearTimer(timer);
        host.setGlobal(CALLBACK_NAME, undefined);
        rejectPending = null;
      }
      function fail(error: MapsLoadError): void {
        finish();
        script?.remove();
        pending = null;
        reject(error);
      }
      function timeOut(): void {
        fail(new MapsLoadError("timeout", "The Google Maps script took too long to load."));
        // The tag is gone but the browser may still run the script later. Google calls this name when
        // it does, so leave something callable instead of an error; a retry then finds the API ready.
        host.setGlobal(CALLBACK_NAME, () => undefined);
      }
      function importLibraries(): void {
        finish();
        importApi(host).then(resolve, (error: unknown) => {
          pending = null;
          reject(
            error instanceof MapsLoadError ? error : new MapsLoadError("api", "The Google Maps libraries failed to load."),
          );
        });
      }
      rejectPending = fail;

      host.setGlobal(AUTH_FAILURE_NAME, handleAuthFailure);
      // The script already ran (a late load after a timeout, or an earlier api failure): never add a second tag.
      if (host.hasApi()) {
        importLibraries();
        return;
      }
      host.setGlobal(CALLBACK_NAME, importLibraries);
      timer = host.setTimer(timeOut, timeoutMs);
      script = host.appendScript(buildMapsScriptUrl(apiKey), () =>
        fail(new MapsLoadError("script", "The Google Maps script could not be loaded.")),
      );
    });
  }

  return {
    load(apiKey) {
      if (authFailed) return Promise.reject(new MapsLoadError("auth", "Google rejected the Maps API key."));
      pending ??= start(apiKey);
      return pending;
    },
    onAuthFailure(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

let browserLoader: MapsLoader | null = null;

// Created on first use so that importing this module never touches `window`.
function sharedLoader(): MapsLoader {
  browserLoader ??= createMapsLoader(createBrowserHost());
  return browserLoader;
}

export function loadGoogleMaps(apiKey: string): Promise<GoogleMapsApi> {
  return sharedLoader().load(apiKey);
}

export function onMapsAuthFailure(listener: () => void): () => void {
  return sharedLoader().onAuthFailure(listener);
}

/* ---- Pins: one custom OverlayView per place ---- */

export interface PinHandle {
  setSelected(selected: boolean): void;
  remove(): void;
}

export interface PinRequest {
  api: GoogleMapsApi;
  map: GoogleMap;
  place: Place;
  /** The pin's accessible name. */
  title: string;
  selected: boolean;
  document: Document;
  onClick: () => void;
  /** Google calls the overlay back on its own schedule, outside any try/catch of ours: failures there are reported here. */
  onError: (error: unknown) => void;
}

/**
 * One pin: a custom overlay whose element sits in the map's mouse-target pane, so it works without a
 * Map ID and logs no deprecation warning. `draw` runs on every pan and zoom and puts the tail tip on
 * the place's coordinate. The rest of the app only sees a `PinHandle`.
 */
export function createPin(request: PinRequest): PinHandle {
  const { api, map, place, document: doc, onClick, onError } = request;
  const element = buildPinElement(doc, place, { title: request.title, selected: request.selected });
  const position = new api.LatLng(place.lat, place.lng);

  class PinOverlay extends api.OverlayView {
    onAdd(): void {
      const panes = this.getPanes();
      if (!panes) {
        onError(new MapsLoadError("api", "The Google Maps overlay had no pane to draw into."));
        return;
      }
      panes.overlayMouseTarget.appendChild(element);
      // Documented: stops click and tap here from reaching the map, whose own click clears the selection.
      api.OverlayView.preventMapHitsFrom(element);
    }

    draw(): void {
      // No projection yet (the map has not finished its first layout): the next draw positions it.
      const point = this.getProjection()?.fromLatLngToDivPixel(position);
      if (!point) return;
      const origin = pinOrigin(point.x, point.y);
      element.style.left = `${origin.left}px`;
      element.style.top = `${origin.top}px`;
    }

    onRemove(): void {
      element.remove();
    }
  }

  const overlay = new PinOverlay();
  element.addEventListener("click", onClick);
  overlay.setMap(map);
  return {
    setSelected: (selected) => setPinSelected(element, selected),
    remove() {
      element.removeEventListener("click", onClick);
      overlay.setMap(null);
    },
  };
}
