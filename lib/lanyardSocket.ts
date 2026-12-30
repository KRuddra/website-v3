import { LanyardError, isRecord, parseLanyardData } from "@/lib/lanyard";
import type { LanyardData } from "@/lib/lanyard";

/** Pure helpers for Lanyard's websocket protocol (https://github.com/Phineas/lanyard#socket). No sockets here. */

export const OP_EVENT = 0;
export const OP_HELLO = 1;
export const OP_INITIALIZE = 2;
export const OP_HEARTBEAT = 3;

/** Heartbeat intervals outside this range are not trusted. */
const MIN_HEARTBEAT_MS = 5_000;
const MAX_HEARTBEAT_MS = 120_000;

/** Reconnect delay doubles from 1 s and stops growing here. */
const BACKOFF_BASE_MS = 1_000;
export const BACKOFF_CAP_MS = 30_000;
/** Failed connection attempts in a row after which the hook falls back to polling. */
export const MAX_SOCKET_ATTEMPTS = 5;

export interface LanyardFrame {
  op: number;
  /** Event name, for op 0. */
  t?: string;
  d?: unknown;
}

/** Parse one websocket message. Throws `LanyardError` when it is not a frame. */
export function parseFrame(raw: unknown): LanyardFrame {
  if (typeof raw !== "string") throw new LanyardError("socket message is not text");
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new LanyardError("socket message is not JSON");
  }
  if (!isRecord(value) || typeof value.op !== "number") throw new LanyardError("socket message has no op");
  return {
    op: value.op,
    ...(typeof value.t === "string" ? { t: value.t } : {}),
    ...("d" in value ? { d: value.d } : {}),
  };
}

/** Heartbeat interval from a hello frame, kept within a sane range. Throws `LanyardError`. */
export function heartbeatIntervalFromHello(frame: LanyardFrame): number {
  if (frame.op !== OP_HELLO || !isRecord(frame.d)) throw new LanyardError("not a hello frame");
  const interval = frame.d.heartbeat_interval;
  if (typeof interval !== "number" || !Number.isFinite(interval)) {
    throw new LanyardError("hello has no heartbeat_interval");
  }
  return Math.min(MAX_HEARTBEAT_MS, Math.max(MIN_HEARTBEAT_MS, interval));
}

/** Op 2: subscribe to one user. */
export function initPayload(userId: string): string {
  return JSON.stringify({ op: OP_INITIALIZE, d: { subscribe_to_id: userId } });
}

export function heartbeatPayload(): string {
  return JSON.stringify({ op: OP_HEARTBEAT });
}

/**
 * The presence carried by an event frame. INIT_STATE and PRESENCE_UPDATE carry the
 * full presence; any other frame returns undefined. Throws `LanyardError` when one
 * of those two carries a malformed payload.
 */
export function applyEvent(frame: LanyardFrame): LanyardData | undefined {
  if (frame.op !== OP_EVENT) return undefined;
  if (frame.t !== "INIT_STATE" && frame.t !== "PRESENCE_UPDATE") return undefined;
  return parseLanyardData(frame.d);
}

/** Delay before reconnect attempt number `attempt` (0 for the first), capped. */
export function nextBackoff(attempt: number): number {
  if (!Number.isInteger(attempt) || attempt < 0) return BACKOFF_BASE_MS;
  return Math.min(BACKOFF_CAP_MS, BACKOFF_BASE_MS * 2 ** Math.min(attempt, 16));
}
