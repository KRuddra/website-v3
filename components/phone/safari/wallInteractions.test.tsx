import { readFileSync } from "node:fs";
import { join } from "node:path";
import type * as React from "react";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DRAWING_ENTRY, NOTE_ENTRY } from "@/lib/__fixtures__/guestbookEntries";
import type { GuestbookView } from "@/types/guestbook";

// A stand-in for the hooks these components use, so they can be rendered by hand in the node environment.
// Refs keep their slot between renders like the real ones; a layout effect runs only when its dependencies
// changed since the last render, which is the rule the entry's focus effect depends on.
const harness = vi.hoisted(() => ({
  refs: [] as { current: unknown }[],
  refIndex: 0,
  states: [] as unknown[],
  stateIndex: 0,
  effectSlots: [] as { deps?: readonly unknown[] }[],
  effectIndex: 0,
  pending: [] as (() => void)[],
}));

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof React>();
  return {
    ...actual,
    useRef: (initial: unknown) => {
      const slot = (harness.refs[harness.refIndex] ??= { current: initial });
      harness.refIndex += 1;
      return slot;
    },
    useState: (initial: unknown) => {
      const index = harness.stateIndex++;
      if (!(index in harness.states)) harness.states[index] = initial;
      return [harness.states[index], vi.fn()];
    },
    useLayoutEffect: (effect: () => void, deps: readonly unknown[]) => {
      const slot = (harness.effectSlots[harness.effectIndex] ??= {});
      harness.effectIndex += 1;
      const changed = slot.deps === undefined || deps.some((dep, i) => !Object.is(dep, slot.deps?.[i]));
      slot.deps = deps;
      if (changed) harness.pending.push(effect);
    },
  };
});

import { GuestbookEntryItem } from "./GuestbookEntryItem";
import { GuestbookGrid } from "./GuestbookGrid";
import { WallBar } from "./WallBar";

beforeEach(() => {
  harness.refs = [];
  harness.states = [];
  harness.effectSlots = [];
  harness.pending = [];
});

type AnyElement = ReactElement<Record<string, unknown>>;

/** Calls a memoised component's function directly: it is what React would call to render it. */
function renderMemo(component: unknown, props: unknown): AnyElement {
  harness.refIndex = 0;
  harness.stateIndex = 0;
  harness.effectIndex = 0;
  return (component as { type: (p: unknown) => AnyElement }).type(props);
}

function flushEffects(): void {
  const effects = harness.pending;
  harness.pending = [];
  for (const effect of effects) effect();
}

function childrenOf(element: AnyElement): AnyElement[] {
  const { children } = element.props as { children?: unknown };
  return [children].flat(Infinity).filter((child): child is AnyElement => typeof child === "object" && child !== null && "props" in child);
}

function findAll(root: AnyElement, test: (element: AnyElement) => boolean): AnyElement[] {
  const below = childrenOf(root).flatMap((child) => findAll(child, test));
  return test(root) ? [root, ...below] : below;
}

describe("grid tile", () => {
  it("calls onPick with its entry's id when the rendered button is clicked", () => {
    const onPick = vi.fn();
    const grid = GuestbookGrid({ entries: [NOTE_ENTRY, DRAWING_ENTRY], onPick }) as AnyElement;
    const tiles = childrenOf(grid);
    expect(tiles).toHaveLength(2);
    const buttons = tiles.map((tile) => {
      const item = renderMemo(tile.type, tile.props);
      return findAll(item, (el) => el.type === "button")[0]!;
    });
    expect(onPick).not.toHaveBeenCalled();
    (buttons[1]!.props.onClick as () => void)();
    expect(onPick).toHaveBeenCalledTimes(1);
    expect(onPick).toHaveBeenLastCalledWith(DRAWING_ENTRY.id);
    (buttons[0]!.props.onClick as () => void)();
    expect(onPick).toHaveBeenLastCalledWith(NOTE_ENTRY.id);
  });
});

describe("list entry focus", () => {
  function fakeItem() {
    return { offsetTop: 1000, offsetHeight: 100, offsetParent: { clientHeight: 400, scrollTo: vi.fn() }, focus: vi.fn() };
  }

  /** Renders an entry as the framework would: the DOM node is attached to the ref before the effects run. */
  function mount(props: { focus: boolean; onFocused: () => void }, node: ReturnType<typeof fakeItem> | null) {
    const render = (next = props) => {
      renderMemo(GuestbookEntryItem, { entry: NOTE_ENTRY, now: null, fresh: false, ...next });
      if (harness.refs[0]) harness.refs[0].current = node;
      flushEffects();
    };
    render();
    return render;
  }

  it("centres and focuses the entry once, tells the list once, and not again on a re-render", () => {
    const item = fakeItem();
    const onFocused = vi.fn();
    const rerender = mount({ focus: true, onFocused }, item);
    expect(item.offsetParent.scrollTo).toHaveBeenCalledTimes(1);
    expect(item.offsetParent.scrollTo).toHaveBeenCalledWith({ top: 850, behavior: "auto" });
    expect(item.focus).toHaveBeenCalledTimes(1);
    expect(item.focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(onFocused).toHaveBeenCalledTimes(1);

    rerender();
    rerender();
    expect(item.offsetParent.scrollTo).toHaveBeenCalledTimes(1);
    expect(item.focus).toHaveBeenCalledTimes(1);
    expect(onFocused).toHaveBeenCalledTimes(1);
  });

  it("does nothing for an entry that was not asked to focus", () => {
    const item = fakeItem();
    const onFocused = vi.fn();
    mount({ focus: false, onFocused }, item);
    expect(item.offsetParent.scrollTo).not.toHaveBeenCalled();
    expect(item.focus).not.toHaveBeenCalled();
    expect(onFocused).not.toHaveBeenCalled();
  });

  it("focuses again when it is asked again after the request was cleared", () => {
    const item = fakeItem();
    const onFocused = vi.fn();
    const rerender = mount({ focus: true, onFocused }, item);
    rerender({ focus: false, onFocused });
    rerender({ focus: true, onFocused });
    expect(item.focus).toHaveBeenCalledTimes(2);
    expect(onFocused).toHaveBeenCalledTimes(2);
  });

  it("does not call onFocused when there is no node to focus", () => {
    const onFocused = vi.fn();
    mount({ focus: true, onFocused }, null);
    expect(onFocused).not.toHaveBeenCalled();
  });
});

describe("WallBar keys", () => {
  function setup(view: GuestbookView) {
    const onView = vi.fn<(view: GuestbookView) => void>();
    const bar = renderMemo(WallBar, { count: 3, view, onView });
    const radios = findAll(bar, (el) => el.props.role === "radio");
    // Attach stand-in buttons through the rendered ref callbacks, as React would.
    const nodes = radios.map(() => ({ focus: vi.fn() }));
    radios.forEach((radio, i) => (radio.props.ref as (node: unknown) => void)(nodes[i]));
    const press = (key: string, from = view === "list" ? 0 : 1) => {
      const event = { key, preventDefault: vi.fn() };
      (radios[from]!.props.onKeyDown as (e: unknown) => void)(event);
      return event;
    };
    return { onView, radios, nodes, press };
  }

  it("renders the List and Grid radios", () => {
    const { radios } = setup("list");
    expect(radios.map((r) => r.props["aria-label"])).toEqual(["List", "Grid"]);
  });

  it.each(["ArrowRight", "ArrowDown"])("%s from the list selects the grid, prevents the default and focuses the grid radio", (key) => {
    const { onView, nodes, press } = setup("list");
    const event = press(key);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(onView).toHaveBeenCalledTimes(1);
    expect(onView).toHaveBeenCalledWith("grid");
    expect(nodes[1]!.focus).toHaveBeenCalledTimes(1);
    expect(nodes[0]!.focus).not.toHaveBeenCalled();
  });

  it.each(["ArrowLeft", "ArrowUp"])("%s from the grid selects the list", (key) => {
    const { onView, nodes, press } = setup("grid");
    const event = press(key);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(onView).toHaveBeenCalledWith("list");
    expect(nodes[0]!.focus).toHaveBeenCalledTimes(1);
  });

  it("wraps: ArrowLeft from the list selects the grid", () => {
    const { onView, press } = setup("list");
    press("ArrowLeft");
    expect(onView).toHaveBeenCalledWith("grid");
  });

  it.each(["Tab", "Enter", " ", "Home", "a"])("leaves %s alone: no default prevented, nothing selected", (key) => {
    const { onView, nodes, press } = setup("list");
    const event = press(key);
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(onView).not.toHaveBeenCalled();
    expect(nodes.every((node) => node.focus.mock.calls.length === 0)).toBe(true);
  });

  it("selects a view on click, but not the one already selected", () => {
    const { onView, radios } = setup("list");
    (radios[0]!.props.onClick as () => void)();
    expect(onView).not.toHaveBeenCalled();
    (radios[1]!.props.onClick as () => void)();
    expect(onView).toHaveBeenCalledWith("grid");
  });

  it("shows the count it is given", () => {
    const bar = renderMemo(WallBar, { count: 340, view: "list", onView: vi.fn() });
    const count = findAll(bar, (el) => el.type === "span")[0]!;
    expect(count.props.children).toEqual([340, " signed"]);
  });
});

describe("wall stylesheet", () => {
  const css = readFileSync(join(process.cwd(), "components", "phone", "safari", "safari.module.css"), "utf8");
  const rule = (selector: string): string => new RegExp(`(?:^|\\n)${selector.replace(".", "\\.")}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? "";

  it("lets the browser skip off-screen grid tiles, with a stand-in height close to the real 4:3 tile", () => {
    const tile = rule(".tileItem");
    expect(tile).toMatch(/content-visibility:\s*auto/);
    expect(tile).toMatch(/contain-intrinsic-block-size:\s*auto 101px/);
    // Room for the tile's ring and focus outline inside the paint-contained item, with no change to the layout.
    expect(tile).toMatch(/margin:\s*-4px/);
    expect(tile).toMatch(/padding:\s*4px/);
  });

  it("leaves list entries alone, so the scroll-to-entry jump measures real heights", () => {
    expect(rule(".entry")).not.toMatch(/content-visibility/);
  });
});
