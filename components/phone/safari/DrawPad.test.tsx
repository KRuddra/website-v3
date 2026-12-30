import type * as React from "react";
import type { ReactElement } from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import type { GuestbookAction } from "@/types/guestbook";

// Keeps the pad's useRef slot between calls, so the handlers can be driven as a pointer would.
const harness = vi.hoisted(() => ({ refs: [] as { current: unknown }[], index: 0 }));

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof React>();
  return {
    ...actual,
    useRef: (initial: unknown) => {
      const slot = (harness.refs[harness.index] ??= { current: initial });
      harness.index += 1;
      return slot;
    },
  };
});

import { DrawPad } from "./DrawPad";

type Handler = (event: unknown) => void;
interface PadProps {
  onPointerDown: Handler;
  onPointerMove: Handler;
  onPointerUp: Handler;
  onPointerCancel: Handler;
  onLostPointerCapture: Handler;
}

const RECT = { left: 0, top: 0, width: 500, height: 375 };

function pointerEvent(pointerId: number, x: number, y: number, extra: Record<string, unknown> = {}) {
  return {
    pointerId,
    isPrimary: true,
    pointerType: "touch",
    button: 0,
    clientX: x,
    clientY: y,
    currentTarget: {
      getBoundingClientRect: () => RECT,
      setPointerCapture: vi.fn(),
      hasPointerCapture: () => false,
      releasePointerCapture: vi.fn(),
    },
    ...extra,
  };
}

function setup(locked = false) {
  const dispatch = vi.fn<(action: GuestbookAction) => void>();
  const render = (): PadProps => {
    harness.index = 0;
    const element = (DrawPad as (props: unknown) => ReactElement)({ strokes: [], dispatch, locked });
    return (element as ReactElement<PadProps>).props;
  };
  return { dispatch, render };
}

beforeEach(() => {
  harness.refs = [];
});

describe("DrawPad pointer handling", () => {
  it("begins a stroke on down, extends on move and ends on up", () => {
    const { dispatch, render } = setup();
    render().onPointerDown(pointerEvent(1, 250, 187.5));
    render().onPointerMove(pointerEvent(1, 500, 375));
    render().onPointerUp(pointerEvent(1, 500, 375));
    expect(dispatch.mock.calls.map(([a]) => a)).toEqual([
      { type: "beginStroke", x: 500, y: 375 },
      { type: "extendStroke", x: 1000, y: 750 },
      { type: "endStroke" },
    ]);
  });

  it("ends the stroke when the pointer is cancelled", () => {
    const { dispatch, render } = setup();
    render().onPointerDown(pointerEvent(1, 10, 10));
    render().onPointerCancel(pointerEvent(1, 10, 10));
    expect(dispatch).toHaveBeenLastCalledWith({ type: "endStroke" });
  });

  it("ends the stroke on a lost pointer capture, so the next stroke can start", () => {
    const { dispatch, render } = setup();
    render().onPointerDown(pointerEvent(1, 10, 10));
    render().onLostPointerCapture(pointerEvent(1, 10, 10));
    expect(dispatch).toHaveBeenLastCalledWith({ type: "endStroke" });
    render().onPointerDown(pointerEvent(2, 20, 20));
    expect(dispatch.mock.calls.filter(([a]) => a.type === "beginStroke")).toHaveLength(2);
  });

  it("blocks a second stroke until the first one ends", () => {
    const { dispatch, render } = setup();
    render().onPointerDown(pointerEvent(1, 10, 10));
    render().onPointerDown(pointerEvent(2, 20, 20));
    expect(dispatch.mock.calls.filter(([a]) => a.type === "beginStroke")).toHaveLength(1);
  });

  it("ignores a pointer that is not drawing, a secondary pointer and a right mouse button", () => {
    const { dispatch, render } = setup();
    render().onPointerMove(pointerEvent(1, 10, 10));
    render().onPointerUp(pointerEvent(1, 10, 10));
    render().onPointerDown(pointerEvent(1, 10, 10, { isPrimary: false }));
    render().onPointerDown(pointerEvent(1, 10, 10, { pointerType: "mouse", button: 2 }));
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("ignores pointerdown while a post is pending", () => {
    const { dispatch, render } = setup(true);
    const event = pointerEvent(1, 10, 10);
    render().onPointerDown(event);
    expect(dispatch).not.toHaveBeenCalled();
    expect(event.currentTarget.setPointerCapture).not.toHaveBeenCalled();
  });
});
