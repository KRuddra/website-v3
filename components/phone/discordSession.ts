import { POLL_INTERVAL_MS, REQUEST_TIMEOUT_MS, describeFailure, failed, nextFailureCount, reportWarnings, requestPresence } from "@/lib/discordState";
import type { PresenceOutcome } from "@/lib/discordState";
import { LANYARD_SOCKET_URL, toPresenceView } from "@/lib/lanyard";
import {
  MAX_SOCKET_ATTEMPTS,
  OP_HELLO,
  applyEvent,
  heartbeatIntervalFromHello,
  heartbeatPayload,
  initPayload,
  nextBackoff,
  parseFrame,
} from "@/lib/lanyardSocket";

/** A socket that never says hello within this long is dropped and retried. */
const HANDSHAKE_TIMEOUT_MS = 10_000;

type Timer = ReturnType<typeof setTimeout>;

export interface PresenceSessionOptions {
  userId: string;
  /** Every fetch or push, with the count of failures in a row (0 after a good one). */
  onOutcome: (outcome: PresenceOutcome, failedInARow: number) => void;
  /** Injectable for tests. */
  createSocket?: (url: string) => WebSocket;
  fetchImpl?: typeof fetch;
  /**
   * True when the caller already holds a value (for instance from a prefetch). The
   * socket's INIT_STATE refreshes it, so the REST fetch is then skipped; REST stays
   * as the first value when nothing is held, and as the polling fallback.
   */
  hasValue?: () => boolean;
}

/** One debug line in development for a failure; visitors see nothing. */
export function report(message: string): void {
  if (process.env.NODE_ENV !== "development") return;
  console.debug(`[discord] ${message}`);
}

/**
 * Live presence while the Discord screen is open and the tab is visible: Lanyard's
 * websocket for pushes (its INIT_STATE is the first value; one REST fetch covers the
 * case where the caller holds nothing yet). The socket
 * reconnects with capped backoff; after too many failed attempts it falls back to
 * polling. Everything is torn down when the tab is hidden and on the returned stop
 * function. Never throws: problems are reported through `onOutcome` as failures.
 */
export function startPresenceSession(options: PresenceSessionOptions): () => void {
  const { userId, onOutcome, createSocket = (url) => new WebSocket(url), fetchImpl, hasValue } = options;
  let stopped = false;
  let socket: WebSocket | undefined;
  let heartbeatTimer: Timer | undefined;
  let handshakeTimer: Timer | undefined;
  let reconnectTimer: Timer | undefined;
  let pollTimer: Timer | undefined;
  let inFlight: AbortController | undefined;
  /** Requests aborted by teardown; their abort is not a failure. */
  const abortedByTeardown = new WeakSet<AbortController>();
  let attempt = 0;
  let failures = 0;
  let pushes = 0;

  function emit(outcome: PresenceOutcome): void {
    if (stopped) return;
    failures = nextFailureCount(failures, outcome);
    if (!outcome.ok) report(`presence update failed, keeping last value: ${outcome.reason}`);
    onOutcome(outcome, failures);
  }

  async function fetchOnce(): Promise<void> {
    if (stopped || document.hidden || inFlight) return;
    const controller = new AbortController();
    inFlight = controller;
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    const pushesAtStart = pushes;
    try {
      const outcome = await requestPresence(userId, controller.signal, fetchImpl);
      // Hiding the tab or stopping aborts the request on purpose: not a failure.
      if (stopped || document.hidden || abortedByTeardown.has(controller)) return;
      // A push that arrived while this was in flight is newer than this answer.
      if (outcome.ok && pushes !== pushesAtStart) return;
      emit(outcome);
    } finally {
      clearTimeout(timeout);
      if (inFlight === controller) inFlight = undefined;
    }
  }

  function clearSocketTimers(): void {
    clearInterval(heartbeatTimer);
    clearTimeout(handshakeTimer);
    heartbeatTimer = undefined;
    handshakeTimer = undefined;
  }

  function closeSocket(): void {
    clearSocketTimers();
    const ws = socket;
    socket = undefined;
    if (ws) ws.close();
  }

  function startPolling(): void {
    if (pollTimer !== undefined) return;
    report("socket unavailable, polling");
    void fetchOnce();
    pollTimer = setInterval(() => void fetchOnce(), POLL_INTERVAL_MS);
  }

  function stopPolling(): void {
    clearInterval(pollTimer);
    pollTimer = undefined;
  }

  function scheduleReconnect(): void {
    if (stopped || document.hidden) return;
    if (attempt >= MAX_SOCKET_ATTEMPTS) {
      startPolling();
      return;
    }
    const delay = nextBackoff(attempt);
    attempt += 1;
    reconnectTimer = setTimeout(connect, delay);
  }

  function sendOrClose(ws: WebSocket, payload: string): void {
    try {
      ws.send(payload);
    } catch (error) {
      report(`socket send failed: ${describeFailure(error)}`);
      ws.close();
    }
  }

  function onHello(ws: WebSocket, interval: number): void {
    clearTimeout(handshakeTimer);
    handshakeTimer = undefined;
    clearInterval(heartbeatTimer);
    sendOrClose(ws, initPayload(userId));
    heartbeatTimer = setInterval(() => sendOrClose(ws, heartbeatPayload()), interval);
  }

  function onMessage(ws: WebSocket, raw: unknown): void {
    try {
      const frame = parseFrame(raw);
      if (frame.op === OP_HELLO) {
        onHello(ws, heartbeatIntervalFromHello(frame));
        return;
      }
      const data = applyEvent(frame);
      if (!data) return;
      attempt = 0;
      pushes += 1;
      reportWarnings(data.warnings);
      emit({ ok: true, presence: toPresenceView(data, Date.now()) });
    } catch (error) {
      emit(failed(describeFailure(error)));
    }
  }

  function connect(): void {
    reconnectTimer = undefined;
    if (stopped || document.hidden) return;
    let ws: WebSocket;
    try {
      ws = createSocket(LANYARD_SOCKET_URL);
    } catch (error) {
      report(`socket could not be created: ${describeFailure(error)}`);
      scheduleReconnect();
      return;
    }
    socket = ws;
    handshakeTimer = setTimeout(() => ws.close(), HANDSHAKE_TIMEOUT_MS);
    ws.onmessage = (event) => onMessage(ws, event.data);
    ws.onerror = () => report("socket error");
    ws.onclose = () => {
      if (socket !== ws) return; // closed on purpose
      socket = undefined;
      clearSocketTimers();
      scheduleReconnect();
    };
  }

  function teardown(): void {
    clearTimeout(reconnectTimer);
    reconnectTimer = undefined;
    stopPolling();
    closeSocket();
    if (inFlight) {
      abortedByTeardown.add(inFlight);
      inFlight.abort();
      inFlight = undefined;
    }
  }

  function begin(): void {
    teardown();
    attempt = 0;
    if (!hasValue?.()) void fetchOnce();
    connect();
  }

  function onVisibilityChange(): void {
    if (stopped) return;
    if (document.hidden) {
      teardown();
      return;
    }
    begin();
  }

  document.addEventListener("visibilitychange", onVisibilityChange);
  if (!document.hidden) begin();

  return () => {
    stopped = true;
    document.removeEventListener("visibilitychange", onVisibilityChange);
    teardown();
  };
}
