import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TapTargets } from "@/components/phone/TapTargets";
import { CLAUDE_TAP_ID, buildTapTargets } from "@/lib/phoneLayout";
import { ClaudeApp } from "./ClaudeApp";
import { ClaudeScreen } from "./ClaudeScreen";
import { CHAT_SUGGESTIONS, INITIAL_CHAT_STATE } from "@/lib/claudeChat";
import type { ChatState } from "@/types/claudeChat";

const noop = () => undefined;
const textOf = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
const tagsOf = (html: string, name: string) => [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, "g"))].map((m) => m[0]);

function screen(chat: Partial<ChatState> = {}) {
  return renderToStaticMarkup(
    <ClaudeScreen
      chat={{ ...INITIAL_CHAT_STATE, ...chat }}
      backRef={createRef<HTMLButtonElement>()}
      textareaRef={createRef<HTMLTextAreaElement>()}
      onBack={noop}
      onNewChat={noop}
      onSuggestion={noop}
      onDraftChange={noop}
      onSend={noop}
    />,
  );
}

const sendTag = (html: string) => tagsOf(html, "button").find((t) => t.includes('aria-label="Send"'))!;

describe("ClaudeApp (closed)", () => {
  const html = renderToStaticMarkup(<ClaudeApp />);

  it("renders the dock host button with its accessible name and collapsed state", () => {
    expect(html).toMatch(/<button[^>]*aria-label="Open Claude"/);
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain('aria-expanded="false"');
  });

  it("renders no screen content", () => {
    expect(html).not.toContain("Ask about Ruddra");
    expect(html).not.toContain("<textarea");
    expect(html).not.toContain('role="dialog"');
  });
});

describe("ClaudeScreen (empty)", () => {
  const html = screen();

  it("shows the headline as the only h1", () => {
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toMatch(/<h1[^>]*>Ask about Ruddra<\/h1>/);
  });

  it("renders each suggestion as a button inside a group labelled by the h1", () => {
    for (const s of CHAT_SUGGESTIONS) {
      expect(html).toMatch(new RegExp(`<button[^>]*type="button"[^>]*>${s.label.replace("?", "\\?")}</button>`));
    }
    const h1Id = html.match(/<h1[^>]*id="([^"]+)"/)?.[1];
    expect(h1Id).toBeTruthy();
    expect(html).toContain(`role="group"`);
    expect(html).toContain(`aria-labelledby="${h1Id}"`);
  });

  it("renders a labelled textarea and no leftover 'not connected' hint", () => {
    const ta = tagsOf(html, "textarea")[0]!;
    expect(ta).toContain('placeholder="Ask about Ruddra…"');
    expect(ta).toContain('aria-label="Message about Ruddra"');
    expect(ta).not.toContain("aria-describedby");
    expect(textOf(html)).not.toMatch(/isn't connected/);
  });

  it("renders Back and New chat buttons with their names", () => {
    expect(html).toMatch(/<button[^>]*aria-label="Back to Home Screen"/);
    expect(html).toMatch(/<button[^>]*aria-label="New chat"/);
  });

  it("is not a form; the log region is mounted but empty, beside the empty state", () => {
    expect(html).not.toContain("<form");
    expect(html).toMatch(/<div[^>]*role="log"[^>]*aria-live="polite"[^>]*aria-label="Conversation with Claude"[^>]*><\/div>/);
    expect(html.indexOf("<h1")).toBeLessThan(html.indexOf('role="log"'));
    expect(textOf(html)).not.toMatch(/Thinking/);
  });

  it("has only Back, New chat, suggestion and Send buttons (plus and mic are not buttons)", () => {
    expect(tagsOf(html, "button")).toHaveLength(2 + CHAT_SUGGESTIONS.length + 1);
  });
});

describe("Send button", () => {
  it("is aria-disabled but still focusable (not natively disabled) when the draft is blank", () => {
    for (const draft of ["", "   "]) {
      const send = sendTag(screen({ draft }));
      expect(send).toContain('aria-disabled="true"');
      expect(send).not.toMatch(/\sdisabled(=""|\s|>)/);
    }
  });

  it("is enabled when there is a draft and nothing pending", () => {
    const html = screen({ draft: "What is Ruddra building right now?" });
    expect(sendTag(html)).toContain('aria-disabled="false"');
    expect(html).toMatch(/<textarea[^>]*>What is Ruddra building right now\?<\/textarea>/);
  });

  it("is aria-disabled while a reply is pending, even with a draft", () => {
    const html = screen({ draft: "next", pending: true, messages: [{ id: "m1", role: "user", text: "hi", source: "user" }] });
    expect(sendTag(html)).toContain('aria-disabled="true"');
  });
});

describe("ClaudeScreen (thread)", () => {
  const messages: ChatState["messages"] = [
    { id: "m1", role: "user", text: "Where does he study?", source: "user" },
    { id: "m2", role: "assistant", text: "At Waterloo <b>x</b>", source: "model" },
    { id: "m3", role: "user", text: "Contact?", source: "user" },
    { id: "m4", role: "assistant", text: "Scripted answer", source: "scripted" },
    { id: "m5", role: "assistant", text: "Fallback answer", source: "fallback" },
  ];
  const html = screen({ messages });

  it("replaces the empty state, and the log has messages", () => {
    expect(html).not.toContain("<h1");
    expect(html).not.toContain('role="group"');
    expect(html).toMatch(/<div[^>]*role="log"[^>]*aria-live="polite"[^>]*aria-label="Conversation with Claude"/);
  });

  it("renders each message with its source and a hidden speaker prefix", () => {
    expect(html).toMatch(/data-source="user"[^>]*><p[^>]*><span[^>]*>You: <\/span>Where does he study\?/);
    for (const source of ["model", "scripted", "fallback"]) expect(html).toContain(`data-source="${source}"`);
    expect(html.match(/Claude: <\/span>/g)).toHaveLength(3);
    expect(html.match(/You: <\/span>/g)).toHaveLength(2);
  });

  it("escapes message text", () => {
    expect(html).toContain("At Waterloo &lt;b&gt;x&lt;/b&gt;");
    expect(html).not.toContain("<b>x</b>");
  });

  it("shows no pending row when nothing is pending", () => {
    expect(textOf(html)).not.toContain("Thinking…");
  });

  it("shows one Thinking… row, after the messages, while pending", () => {
    const pending = screen({ messages: messages.slice(0, 1), pending: true });
    expect(pending.match(/Thinking…/g)).toHaveLength(1);
    expect(pending.indexOf("Where does he study?")).toBeLessThan(pending.indexOf("Thinking…"));
    expect(pending).toContain('role="log"');
  });

  it("shows the thread, not the empty state, while the very first reply is pending", () => {
    const first = screen({ pending: true });
    expect(first).not.toContain("<h1");
    expect(first).toMatch(/role="log"[^>]*>.*Thinking…/);
  });
});

describe("TapTargets with the Claude icon skipped", () => {
  it("renders one span fewer", () => {
    const all = renderToStaticMarkup(<TapTargets />).split("<span").length - 1;
    const skipped = renderToStaticMarkup(<TapTargets skipIds={[CLAUDE_TAP_ID]} />).split("<span").length - 1;
    expect(all).toBe(buildTapTargets().length);
    expect(skipped).toBe(all - 1);
  });
});

describe("Claude sources", () => {
  const dir = join(process.cwd(), "components", "phone", "claude");
  const sources = readdirSync(dir)
    .filter((f) => /\.(tsx?|css)$/.test(f) && !f.includes(".test."))
    .map((f) => ({ file: f, src: readFileSync(join(dir, f), "utf8") }));
  const libSrc = readFileSync(join(process.cwd(), "lib", "claudeChat.ts"), "utf8");
  const all = [...sources, { file: "lib/claudeChat.ts", src: libSrc }];
  // The hook reaches the network only through lib/claudeChatClient.ts, which is the one place that names the route.

  it("finds the sources", () => {
    expect(sources.length).toBeGreaterThanOrEqual(6);
  });

  it.each(all.map((s) => [s.file, s.src] as const))("%s has no network, env or API route reference", (_file, src) => {
    expect(src).not.toMatch(/\bfetch\s*\(/);
    expect(src).not.toContain("process.env");
    expect(src).not.toMatch(/["'`]\/api\//);
    expect(src).not.toMatch(/XMLHttpRequest|WebSocket|EventSource/);
  });

  it.each(sources.map((s) => [s.file, s.src] as const))("%s has no dangerouslySetInnerHTML or cursor style", (_file, src) => {
    expect(src).not.toContain("dangerouslySetInnerHTML");
    expect(src.replace(/\/\*[\s\S]*?\*\//g, "")).not.toMatch(/(^|[\s;{"'])cursor\s*:/m);
  });

  it("emits no inline cursor style or raw HTML injection in markup", () => {
    const html = screen({ draft: "x" });
    expect(html).not.toMatch(/style="[^"]*cursor/);
    expect(html).not.toContain("dangerouslySetInnerHTML");
  });
});

describe("Composer IME handling", () => {
  const src = readFileSync(join(process.cwd(), "components", "phone", "claude", "ClaudeComposer.tsx"), "utf8");

  it("tracks composition with a ref and ignores keyCode 229 as well as isComposing", () => {
    expect(src).toContain("onCompositionStart");
    expect(src).toContain("onCompositionEnd");
    expect(src).toContain("composing.current");
    expect(src).toContain("keyCode === 229");
    expect(src).toContain("isComposing");
  });
});
