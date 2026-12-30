import type * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SAFARI_SCREEN } from "@/lib/phoneLayout";
import { PhoneAppScreen } from "./PhoneAppScreen";

// A static render never runs effects. Here useEffect runs at once, so the shell's keydown listener is
// attached to a stand-in document and can be driven; the start phase is "open" as in the other tests.
vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof React>();
  return {
    ...actual,
    useState: (initial: unknown) => actual.useState(initial === "closed" ? "open" : initial),
    useEffect: (effect: () => void | (() => void)) => void effect(),
  };
});

type Listener = (event: unknown) => void;
const listeners: Listener[] = [];

beforeEach(() => {
  listeners.length = 0;
  vi.stubGlobal("document", {
    addEventListener: (_type: string, fn: Listener) => void listeners.push(fn),
    removeEventListener: vi.fn(),
  });
  vi.stubGlobal("requestAnimationFrame", () => 0);
  vi.stubGlobal("cancelAnimationFrame", () => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function mount(props: { onEscape?: () => boolean; homeInert?: boolean }) {
  const onBack = vi.fn();
  const html = renderToStaticMarkup(
    <PhoneAppScreen kind="safari" open metrics={SAFARI_SCREEN} onBack={onBack} onEscape={props.onEscape} homeInert={props.homeInert} chrome="pages" label="Test" closeLabel="Close Test" themeClass="theme">
      {() => <p>body</p>}
    </PhoneAppScreen>,
  );
  return { onBack, html };
}

function press(key: string) {
  const event = { key, preventDefault: vi.fn() };
  listeners.forEach((fn) => fn(event));
  return event;
}

describe("PhoneAppScreen Escape", () => {
  it("stays open when onEscape takes the key", () => {
    const onEscape = vi.fn(() => true);
    const { onBack } = mount({ onEscape });
    const event = press("Escape");
    expect(onEscape).toHaveBeenCalledTimes(1);
    expect(event.preventDefault).toHaveBeenCalled();
    expect(onBack).not.toHaveBeenCalled();
  });

  it("goes back when onEscape does not take the key", () => {
    const { onBack } = mount({ onEscape: () => false });
    press("Escape");
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("goes back when there is no onEscape, and ignores other keys", () => {
    const { onBack } = mount({});
    press("a");
    expect(onBack).not.toHaveBeenCalled();
    press("Escape");
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("leaves Escape to the IME while composing", () => {
    const onEscape = vi.fn(() => true);
    const { onBack } = mount({ onEscape });
    listeners.forEach((fn) => fn({ key: "Escape", isComposing: true, preventDefault: vi.fn() }));
    expect(onEscape).not.toHaveBeenCalled();
    expect(onBack).not.toHaveBeenCalled();
  });
});

describe("PhoneAppScreen home indicator", () => {
  const homeTag = (html: string) => html.match(/<button[^>]*aria-label="Close Test"[^>]*>/)?.[0] ?? "";

  it("is inert only when homeInert is set", () => {
    expect(homeTag(mount({ homeInert: true }).html)).toMatch(/\binert=""/);
    expect(homeTag(mount({}).html)).not.toMatch(/inert/);
    expect(homeTag(mount({ homeInert: false }).html)).not.toMatch(/inert/);
  });
});
