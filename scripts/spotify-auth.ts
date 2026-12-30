/**
 * One-time local helper that obtains a Spotify refresh token.
 *
 *   npm run spotify:auth            (or: node scripts/spotify-auth.ts)
 *   npm run spotify:auth -- --dotenv path/to/file   (not --env-file: Node itself claims that flag)
 *
 * Reads SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET from the environment and,
 * for anything missing, from ./.env. It prints the refresh token to the terminal
 * and nothing else secret; it never writes anything to disk.
 *
 * NOTE: this is the one documented exception to the "only lib/env.ts reads
 * process.env" rule. It is a standalone dev tool, not part of the app, and runs
 * before the app has any configuration to load.
 */
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import {
  SPOTIFY_AUTH_HOST,
  SPOTIFY_AUTH_PORT,
  SPOTIFY_REDIRECT_URI,
  buildAuthorizeUrl,
  parseEnvFile,
  resolveAuthCredentials,
  statesMatch,
} from "../lib/spotifyAuth.ts";
import type { AuthCredentials } from "../lib/spotifyAuth.ts";

const TOKEN_URL = "https://accounts.spotify.com/api/token";
const TIMEOUT_MS = 5 * 60 * 1000;
const EXCHANGE_TIMEOUT_MS = 10_000;

class AuthScriptError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthScriptError";
  }
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function envFilePath(argv: string[]): string {
  const index = argv.indexOf("--dotenv");
  const value = index === -1 ? undefined : argv[index + 1];
  if (index !== -1 && !value) fail("--dotenv needs a path.");
  return value ?? ".env";
}

async function readEnvFile(path: string): Promise<Record<string, string>> {
  try {
    return parseEnvFile(await readFile(path, "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw new AuthScriptError(`Could not read ${path}.`);
  }
}

async function loadCredentials(path: string): Promise<AuthCredentials> {
  const result = resolveAuthCredentials(process.env, await readEnvFile(path));
  if (result.ok) return result.credentials;
  return fail(
    `Missing ${result.missing.join(" and ")}. Set them in your environment or in ${path} ` +
      "(see .env.example), then run this again.",
  );
}

const PAGE_STYLE = "font-family:system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem";

function sendPage(res: ServerResponse, status: number, heading: string, text: string, done?: () => void): void {
  const html = `<!doctype html><meta charset="utf-8"><title>${heading}</title><body style="${PAGE_STYLE}"><h1>${heading}</h1><p>${text}</p></body>`;
  res.writeHead(status, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    Connection: "close",
  });
  res.end(html, done);
}

async function exchangeCode(code: string, creds: AuthCredentials): Promise<string> {
  const basic = Buffer.from(`${creds.clientId}:${creds.clientSecret}`).toString("base64");
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { Authorization: `Basic ${basic}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: SPOTIFY_REDIRECT_URI,
    }).toString(),
    signal: AbortSignal.timeout(EXCHANGE_TIMEOUT_MS),
  });
  // Response bodies are never printed: on failure only the status is reported.
  if (!res.ok) throw new AuthScriptError(`Spotify rejected the code exchange (HTTP ${res.status}).`);
  const body = (await res.json()) as { refresh_token?: unknown };
  if (typeof body.refresh_token !== "string" || body.refresh_token === "") {
    throw new AuthScriptError("Spotify's response did not include a refresh token.");
  }
  return body.refresh_token;
}

function openBrowser(url: string): void {
  if (process.platform !== "darwin") return;
  execFile("open", [url], (error) => {
    if (error) console.log("Could not open the browser automatically; open the URL above yourself.");
  });
}

function startCallbackServer(
  state: string,
  creds: AuthCredentials,
  onDone: (outcome: { ok: true; refreshToken: string } | { ok: false; message: string }) => void,
): Server {
  let finished = false;

  const handle = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const url = new URL(req.url ?? "/", `http://${SPOTIFY_AUTH_HOST}:${SPOTIFY_AUTH_PORT}`);
    if (req.method !== "GET" || url.pathname !== "/callback") {
      sendPage(res, 404, "Not found", "Nothing here.");
      return;
    }
    // A request with the wrong state is not ours: refuse it and keep waiting.
    if (!statesMatch(state, url.searchParams.get("state"))) {
      sendPage(res, 400, "Request rejected", "This request did not come from the authorisation started by the script.");
      return;
    }
    if (finished) {
      sendPage(res, 409, "Already handled", "This authorisation was already completed. Close this tab.");
      return;
    }
    const code = url.searchParams.get("code");
    if (url.searchParams.has("error") || !code) {
      finished = true;
      const message = "Spotify did not grant access.";
      sendPage(res, 400, "Authorisation failed", `${message} Return to the terminal.`, () => onDone({ ok: false, message }));
      return;
    }
    finished = true;
    try {
      const refreshToken = await exchangeCode(code, creds);
      sendPage(res, 200, "Done", "You can close this tab and return to the terminal.", () =>
        onDone({ ok: true, refreshToken }),
      );
    } catch (error) {
      const message = error instanceof AuthScriptError ? error.message : "The code exchange failed.";
      sendPage(res, 500, "Authorisation failed", "Return to the terminal for details.", () =>
        onDone({ ok: false, message }),
      );
    }
  };

  return createServer((req, res) => {
    handle(req, res).catch(() => {
      sendPage(res, 500, "Authorisation failed", "Return to the terminal.", () =>
        onDone({ ok: false, message: "Unexpected error while handling the callback." }),
      );
    });
  });
}

async function main(): Promise<void> {
  const creds = await loadCredentials(envFilePath(process.argv.slice(2)));
  const state = randomBytes(16).toString("hex");

  let timer: NodeJS.Timeout | undefined;
  const server = startCallbackServer(state, creds, (outcome) => {
    clearTimeout(timer);
    server.close();
    server.closeAllConnections();
    if (!outcome.ok) fail(outcome.message);
    console.log(`\nRefresh token:\n${outcome.refreshToken}\n`);
    console.log("Put it in .env as SPOTIFY_REFRESH_TOKEN=<token>, then restart the app.");
  });

  server.on("error", (error: NodeJS.ErrnoException) => {
    if (error.code === "EADDRINUSE") fail(`Port ${SPOTIFY_AUTH_PORT} is already in use; free it and try again.`);
    fail(`Could not start the local server (${error.code ?? "unknown error"}).`);
  });

  server.listen(SPOTIFY_AUTH_PORT, SPOTIFY_AUTH_HOST, () => {
    const url = buildAuthorizeUrl({ clientId: creds.clientId, state });
    console.log(`Open this URL and approve access (redirect URI must be ${SPOTIFY_REDIRECT_URI}):\n\n${url}\n`);
    openBrowser(url);
    timer = setTimeout(() => {
      server.close();
      server.closeAllConnections();
      fail("Timed out after 5 minutes waiting for Spotify. Run the script again.");
    }, TIMEOUT_MS);
  });
}

main().catch((error: unknown) => {
  fail(error instanceof AuthScriptError ? error.message : "Unexpected error.");
});
