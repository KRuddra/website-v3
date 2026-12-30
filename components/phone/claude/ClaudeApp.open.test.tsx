import type * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ClaudeApp } from "./ClaudeApp";

// A static render never runs effects, so PhoneAppScreen stays in its "closed" phase and renders
// nothing. Starting that one state at "open" serialises the open dialog without a DOM.
vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof React>();
  return { ...actual, useState: (initial: unknown) => actual.useState(initial === "closed" ? "open" : initial) };
});

describe("ClaudeApp (screen rendered open)", () => {
  const html = renderToStaticMarkup(<ClaudeApp />);

  it("renders the dialog labelled for Claude with the chat content", () => {
    expect(html).toContain("data-claude-screen");
    expect(html).toContain("Claude, ask about Ruddra");
    expect(html).toContain("Ask about Ruddra");
    expect(html).toContain("<textarea");
  });

  it("starts with an aria-disabled Send, no form, and a Close Claude control", () => {
    expect(html).toMatch(/<button[^>]*aria-label="Send"[^>]*aria-disabled="true"/);
    expect(html).not.toContain("<form");
    expect(html).toContain("Close Claude");
  });
});
