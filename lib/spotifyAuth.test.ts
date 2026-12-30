import { describe, expect, it } from "vitest";
import {
  SPOTIFY_REDIRECT_URI,
  buildAuthorizeUrl,
  parseEnvFile,
  parseEnvLine,
  resolveAuthCredentials,
  statesMatch,
} from "@/lib/spotifyAuth";

describe("buildAuthorizeUrl", () => {
  it("builds a code-flow URL with both scopes, the fixed redirect URI and the state", () => {
    const url = new URL(buildAuthorizeUrl({ clientId: "cid", state: "st4te" }));
    expect(url.origin + url.pathname).toBe("https://accounts.spotify.com/authorize");
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("client_id")).toBe("cid");
    expect(url.searchParams.get("scope")).toBe("user-read-currently-playing user-read-recently-played");
    expect(url.searchParams.get("redirect_uri")).toBe("http://127.0.0.1:8888/callback");
    expect(url.searchParams.get("redirect_uri")).toBe(SPOTIFY_REDIRECT_URI);
    expect(url.searchParams.get("state")).toBe("st4te");
  });

  it("never includes a client secret", () => {
    expect(buildAuthorizeUrl({ clientId: "cid", state: "s" })).not.toMatch(/secret/i);
  });
});

describe("statesMatch", () => {
  it("accepts an identical state", () => {
    expect(statesMatch("abc123", "abc123")).toBe(true);
  });

  it.each([
    ["different", "abc124"],
    ["shorter", "abc12"],
    ["longer", "abc1234"],
    ["empty", ""],
    ["null", null],
    ["undefined", undefined],
  ])("rejects a %s state", (_label, received) => {
    expect(statesMatch("abc123", received)).toBe(false);
  });
});

describe("parseEnvLine", () => {
  it.each([
    ["KEY=value", ["KEY", "value"]],
    ["  KEY = value  ", ["KEY", "value"]],
    ["export KEY=value", ["KEY", "value"]],
    ['KEY="va lue"', ["KEY", "va lue"]],
    ["KEY='va lue'", ["KEY", "va lue"]],
    ["KEY=value # note", ["KEY", "value"]],
    ['KEY="va # lue"', ["KEY", "va # lue"]],
    ["KEY=a=b", ["KEY", "a=b"]],
    ["KEY=", ["KEY", ""]],
    ["KEY=abc#def", ["KEY", "abc#def"]],
  ])("parses %j", (line, expected) => {
    expect(parseEnvLine(line)).toStrictEqual(expected);
  });

  it.each(["", "   ", "# comment", "no equals sign", "1BAD=x", "=x"])("ignores %j", (line) => {
    expect(parseEnvLine(line)).toBeNull();
  });
});

describe("parseEnvFile", () => {
  it("handles CRLF, comments and later duplicates winning", () => {
    const content = "# c\r\nA=1\r\n\r\nB=two\r\nA=3\r\n";
    expect(parseEnvFile(content)).toStrictEqual({ A: "3", B: "two" });
  });
});

describe("resolveAuthCredentials", () => {
  it("prefers the environment over the file", () => {
    const result = resolveAuthCredentials(
      { SPOTIFY_CLIENT_ID: "env-id", SPOTIFY_CLIENT_SECRET: "env-secret" },
      { SPOTIFY_CLIENT_ID: "file-id", SPOTIFY_CLIENT_SECRET: "file-secret" },
    );
    expect(result).toStrictEqual({ ok: true, credentials: { clientId: "env-id", clientSecret: "env-secret" } });
  });

  it("fills gaps from the file", () => {
    const result = resolveAuthCredentials({ SPOTIFY_CLIENT_ID: "env-id" }, { SPOTIFY_CLIENT_SECRET: "file-secret" });
    expect(result).toStrictEqual({ ok: true, credentials: { clientId: "env-id", clientSecret: "file-secret" } });
  });

  it("names exactly what is missing", () => {
    expect(resolveAuthCredentials({}, {})).toStrictEqual({
      ok: false,
      missing: ["SPOTIFY_CLIENT_ID", "SPOTIFY_CLIENT_SECRET"],
    });
    expect(resolveAuthCredentials({ SPOTIFY_CLIENT_ID: "x" }, {})).toStrictEqual({
      ok: false,
      missing: ["SPOTIFY_CLIENT_SECRET"],
    });
  });

  it("treats blank and non-printable values as missing", () => {
    const result = resolveAuthCredentials({ SPOTIFY_CLIENT_ID: "  ", SPOTIFY_CLIENT_SECRET: "a b" }, {});
    expect(result).toStrictEqual({ ok: false, missing: ["SPOTIFY_CLIENT_ID", "SPOTIFY_CLIENT_SECRET"] });
  });
});
