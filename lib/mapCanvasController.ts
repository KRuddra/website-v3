import { MapsLoadError } from "@/lib/googleMapsLoader";
import type { MapsLoadReason } from "@/lib/googleMapsLoader";
import { scrubSecret } from "@/lib/scrubSecret";
import type { GoogleMap, GoogleMapsApi, MapsEventListener } from "@/types/googleMaps";

export type CanvasStatus = "loading" | "ready" | "failed";

/** Why a mount failed: a loader reason, or "unexpected" for anything else that was thrown. */
export type FailureReason = MapsLoadReason | "unexpected";

/** A map that has been put on the page. */
export interface AttachedMap {
  map: GoogleMap;
  /** True when the map has already gone idle once (a reused map), so no idle will come to wait for. */
  ready: boolean;
  /** Takes the map's container back off the page. The map itself lives on. */
  detach(): void;
}

/** Everything the controller needs from outside, so tests can supply fakes. */
export interface CanvasEnvironment {
  apiKey: string;
  /** How long after the map is created `idle` may take before the mount counts as failed. */
  timeoutMs: number;
  loadApi(): Promise<GoogleMapsApi>;
  onAuthFailure(listener: () => void): () => void;
  /** Creates the map once per page and puts its container on the page, or puts the existing one back. */
  attach(api: GoogleMapsApi): AttachedMap;
  setTimer(callback: () => void, ms: number): number;
  clearTimer(handle: number): void;
  logError(message: string): void;
}

export interface CanvasEvents {
  onStatus(status: CanvasStatus, reason?: FailureReason): void;
  onClearSelection(): void;
  /** The map is on the page: pins and camera can be driven now. */
  onAttached(api: GoogleMapsApi, map: GoogleMap): void;
}

export interface MapCanvasController {
  start(): void;
  /** Stops everything and reports nothing more. Safe to call twice. */
  stop(): void;
  /** Reports a failure from outside the controller (pins, camera). Ignored once stopped or already failed. */
  fail(error: unknown): void;
}

function reasonOf(error: unknown): FailureReason {
  return error instanceof MapsLoadError ? error.reason : "unexpected";
}

function describeUnexpected(error: unknown, secret: string): string {
  if (error instanceof Error) return `${scrubSecret(error.name, secret)}: ${scrubSecret(error.message, secret)}`;
  return scrubSecret(String(error), secret);
}

/**
 * The non-React half of the map canvas: load, attach, wait for the first idle, and report status.
 * Guarantees: one "failed" per mount and no "ready" after it; nothing at all after `stop`; and a map
 * that never goes idle fails at the timeout instead of spinning forever.
 */
export function createMapCanvasController(env: CanvasEnvironment, events: CanvasEvents): MapCanvasController {
  let stopped = false;
  let failed = false;
  let ready = false;
  let timer: number | null = null;
  let stopAuth: (() => void) | null = null;
  let attached: AttachedMap | null = null;
  const listeners: MapsEventListener[] = [];

  function clearWatchdog(): void {
    if (timer === null) return;
    env.clearTimer(timer);
    timer = null;
  }

  function logFailure(error: unknown, reason: FailureReason): void {
    // The reason is all a developer needs from our own errors; never log the key.
    env.logError(`Google Maps unavailable (${reason})`);
    if (!(error instanceof MapsLoadError)) env.logError(describeUnexpected(error, env.apiKey));
  }

  function fail(error: unknown): void {
    if (stopped || failed) return;
    failed = true;
    clearWatchdog();
    const reason = reasonOf(error);
    logFailure(error, reason);
    events.onStatus("failed", reason);
  }

  function becomeReady(): void {
    if (stopped || failed || ready) return;
    ready = true;
    clearWatchdog();
    events.onStatus("ready");
  }

  function waitForIdle(map: GoogleMap): void {
    const idle = map.addListener("idle", () => {
      idle.remove();
      becomeReady();
    });
    listeners.push(idle);
    timer = env.setTimer(
      () => fail(new MapsLoadError("timeout", "The map did not finish drawing in time.")),
      env.timeoutMs,
    );
  }

  function attachMap(api: GoogleMapsApi): void {
    if (stopped) return;
    try {
      attached = env.attach(api);
      const { map } = attached;
      events.onAttached(api, map);
      listeners.push(map.addListener("click", () => events.onClearSelection()));
      if (attached.ready) becomeReady();
      else waitForIdle(map);
    } catch (error: unknown) {
      fail(error);
    }
  }

  return {
    start() {
      stopAuth = env.onAuthFailure(() => fail(new MapsLoadError("auth", "Google rejected the Maps API key.")));
      env.loadApi().then(attachMap, fail);
    },
    stop() {
      if (stopped) return;
      stopped = true;
      clearWatchdog();
      stopAuth?.();
      for (const listener of listeners) listener.remove();
      listeners.length = 0;
      attached?.detach();
      attached = null;
    },
    fail,
  };
}
