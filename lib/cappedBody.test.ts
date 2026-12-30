import { describe, expect, it } from "vitest";
import { BodyError, readJsonBody } from "./cappedBody";

const req = (body: BodyInit | null, headers: Record<string, string> = {}): Request =>
  new Request("http://localhost/x", { method: "POST", body, headers });

describe("readJsonBody", () => {
  it("parses JSON within the cap", async () => {
    expect(await readJsonBody(req('{"a":1}'), 100)).toEqual({ a: 1 });
  });

  it("rejects a declared length over the cap without reading", async () => {
    await expect(readJsonBody(req("{}", { "content-length": "101" }), 100)).rejects.toThrow(BodyError);
  });

  it("stops at the first chunk over the cap when no length is declared", async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"a":"' + "x".repeat(200)));
        controller.enqueue(new TextEncoder().encode('"}'));
        controller.close();
      },
    });
    await expect(readJsonBody(new Request("http://localhost/x", { method: "POST", body: stream, duplex: "half" } as RequestInit), 100)).rejects.toThrow("too large");
  });

  it("rejects invalid JSON and an empty body", async () => {
    await expect(readJsonBody(req("{nope"), 100)).rejects.toThrow("not valid JSON");
    await expect(readJsonBody(req(null), 100)).rejects.toThrow(BodyError);
  });

  it("turns a failing stream into a BodyError", async () => {
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.error(new Error("aborted"));
      },
    });
    await expect(readJsonBody(new Request("http://localhost/x", { method: "POST", body: stream, duplex: "half" } as RequestInit), 100)).rejects.toThrow("stream failed");
  });
});
