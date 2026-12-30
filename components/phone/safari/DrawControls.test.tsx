import type * as React from "react";
import type { ReactElement, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Keeps each useRef slot between calls, so the roving radios behave as they would across renders.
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

import { ColourPicker } from "./ColourPicker";
import { DrawControls } from "./DrawControls";
import { SizePicker } from "./SizePicker";
import { arrowStep } from "./useRovingRadios";

interface ButtonProps {
  "aria-label"?: string;
  "aria-checked"?: boolean;
  "aria-pressed"?: boolean;
  "aria-disabled"?: boolean;
  onClick: () => void;
  onKeyDown?: (event: { key: string; preventDefault: () => void }) => void;
  ref?: (el: { focus: () => void } | null) => void;
  children?: ReactNode;
}

/** Every `button` element in the tree an element returns, without rendering child components. */
function buttons(node: ReactNode): ReactElement<ButtonProps>[] {
  if (Array.isArray(node)) return node.flatMap(buttons);
  if (typeof node !== "object" || node === null || !("props" in node)) return [];
  const element = node as ReactElement<{ children?: ReactNode }>;
  const own = element.type === "button" ? [element as ReactElement<ButtonProps>] : [];
  return [...own, ...buttons(element.props.children)];
}

beforeEach(() => {
  harness.refs = [];
});

function key(name: string) {
  return { key: name, preventDefault: vi.fn() };
}

describe("arrowStep", () => {
  it("steps forward on right and down, back on left and up, and not at all on other keys", () => {
    expect([arrowStep("ArrowRight"), arrowStep("ArrowDown")]).toEqual([1, 1]);
    expect([arrowStep("ArrowLeft"), arrowStep("ArrowUp")]).toEqual([-1, -1]);
    expect([arrowStep("Enter"), arrowStep("a"), arrowStep("Tab")]).toEqual([0, 0, 0]);
  });
});

describe("ColourPicker", () => {
  const render = (over: Partial<Parameters<typeof ColourPicker>[0]> = {}) => {
    harness.index = 0;
    const onPen = vi.fn();
    const tree = ColourPicker({ pen: "black", eraser: false, onPen, ...over });
    return { onPen, radios: buttons(tree) };
  };

  it("has the eight colours as radios", () => {
    expect(render().radios.map((b) => b.props["aria-label"])).toEqual(["Black", "Grey", "Red", "Orange", "Yellow", "Green", "Blue", "Purple"]);
  });

  it("picks a colour on click", () => {
    const { onPen, radios } = render();
    radios[3]!.props.onClick();
    expect(onPen).toHaveBeenCalledWith("orange");
  });

  it("moves to the next colour on the right arrow, selects it and focuses it", () => {
    const { onPen, radios } = render({ pen: "red" });
    const focus = vi.fn();
    radios[3]!.props.ref?.({ focus });
    const event = key("ArrowRight");
    radios[2]!.props.onKeyDown?.(event);
    expect(onPen).toHaveBeenCalledWith("orange");
    expect(event.preventDefault).toHaveBeenCalled();
    expect(focus).toHaveBeenCalled();
  });

  it("wraps from the first colour back to the last and from the last to the first", () => {
    const first = render({ pen: "black" });
    first.radios[0]!.props.onKeyDown?.(key("ArrowLeft"));
    expect(first.onPen).toHaveBeenCalledWith("purple");
    const last = render({ pen: "purple" });
    last.radios[7]!.props.onKeyDown?.(key("ArrowDown"));
    expect(last.onPen).toHaveBeenCalledWith("black");
  });

  it("ignores other keys", () => {
    const { onPen, radios } = render();
    const event = key("a");
    radios[0]!.props.onKeyDown?.(event);
    expect(onPen).not.toHaveBeenCalled();
    expect(event.preventDefault).not.toHaveBeenCalled();
  });

  it("does nothing while locked", () => {
    const { onPen, radios } = render({ locked: true });
    radios[2]!.props.onClick();
    radios[0]!.props.onKeyDown?.(key("ArrowRight"));
    expect(onPen).not.toHaveBeenCalled();
  });
});

describe("SizePicker", () => {
  const render = (over: Partial<Parameters<typeof SizePicker>[0]> = {}) => {
    harness.index = 0;
    const onSize = vi.fn();
    const tree = SizePicker({ size: 1, pen: "black", eraser: false, onSize, ...over });
    return { onSize, radios: buttons(tree) };
  };

  it("has thin, medium and thick as radios", () => {
    expect(render().radios.map((b) => b.props["aria-label"])).toEqual(["Thin", "Medium", "Thick"]);
  });

  it("picks a size on click, and moves and wraps with the arrows", () => {
    const click = render();
    click.radios[2]!.props.onClick();
    expect(click.onSize).toHaveBeenCalledWith(3);
    const next = render({ size: 1 });
    next.radios[0]!.props.onKeyDown?.(key("ArrowRight"));
    expect(next.onSize).toHaveBeenCalledWith(2);
    const wrap = render({ size: 3 });
    wrap.radios[2]!.props.onKeyDown?.(key("ArrowRight"));
    expect(wrap.onSize).toHaveBeenCalledWith(1);
  });

  it("does nothing while locked", () => {
    const { onSize, radios } = render({ locked: true });
    radios[1]!.props.onClick();
    radios[0]!.props.onKeyDown?.(key("ArrowRight"));
    expect(onSize).not.toHaveBeenCalled();
  });
});

describe("DrawControls", () => {
  function setup(over: Partial<Parameters<typeof DrawControls>[0]> = {}) {
    const handlers = { onPen: vi.fn(), onSize: vi.fn(), onEraser: vi.fn(), onUndo: vi.fn(), onClear: vi.fn() };
    const tree = DrawControls({ pen: "black", size: 1, eraser: false, hasStrokes: true, ...handlers, ...over });
    const named = (label: string) => buttons(tree).find((b) => b.props["aria-label"] === label);
    const text = (label: string) => buttons(tree).find((b) => b.props.children === label);
    return { handlers, tree, eraser: named("Eraser"), undo: text("Undo"), clear: text("Clear") };
  }

  it("turns the eraser on when pressed off, and off when pressed on", () => {
    const off = setup();
    expect(off.eraser?.props["aria-pressed"]).toBe(false);
    off.eraser?.props.onClick();
    expect(off.handlers.onEraser).toHaveBeenCalledWith(true);
    const on = setup({ eraser: true });
    expect(on.eraser?.props["aria-pressed"]).toBe(true);
    on.eraser?.props.onClick();
    expect(on.handlers.onEraser).toHaveBeenCalledWith(false);
  });

  it("undoes and clears when there are strokes", () => {
    const { handlers, undo, clear } = setup();
    undo?.props.onClick();
    clear?.props.onClick();
    expect(handlers.onUndo).toHaveBeenCalledTimes(1);
    expect(handlers.onClear).toHaveBeenCalledTimes(1);
  });

  it("disables Undo and Clear with no strokes", () => {
    const { handlers, undo, clear } = setup({ hasStrokes: false });
    expect(undo?.props["aria-disabled"]).toBe(true);
    undo?.props.onClick();
    clear?.props.onClick();
    expect(handlers.onUndo).not.toHaveBeenCalled();
    expect(handlers.onClear).not.toHaveBeenCalled();
  });

  it("locks the eraser, Undo and Clear while a post is pending", () => {
    const { handlers, eraser, undo, clear } = setup({ locked: true });
    eraser?.props.onClick();
    undo?.props.onClick();
    clear?.props.onClick();
    expect(handlers.onEraser).not.toHaveBeenCalled();
    expect(handlers.onUndo).not.toHaveBeenCalled();
    expect(handlers.onClear).not.toHaveBeenCalled();
  });
});
