import { GoogleGenAI } from "@google/genai";
import { withDeadline } from "@/lib/claudeChatApi";
import type { InteractionRequest, InteractionResult } from "@/lib/claudeChatApi";
import type { ModerationRequest } from "@/lib/guestbookModeration";

export const GEMINI_TIMEOUT_MS = 20_000;
// Explicit base URL: stops a GOOGLE_GEMINI_BASE_URL environment variable from redirecting the key.
export const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com";

export type GeminiRequest = InteractionRequest | ModerationRequest;

/**
 * One Gemini Interactions call with the settings every route here shares. Exactly one upstream
 * request: no automatic continuation and no retries, our own deadline, a pinned base URL.
 */
export function createGeminiInteraction(apiKey: string): (request: GeminiRequest) => Promise<InteractionResult> {
  // vertexai: false stops GOOGLE_GENAI_USE_VERTEXAI from switching the client to another backend.
  const client = new GoogleGenAI({ apiKey, vertexai: false, httpOptions: { baseUrl: GEMINI_BASE_URL } });
  return (request) =>
    withDeadline(async (signal) => {
      const result = await client.interactions.create(
        // One request only: the token cap is the limit, and a second hop would double the quota use.
        { ...request, automatic_continuation: false },
        {
          // Our own deadline (withDeadline). A signal takes precedence over the SDK's timeout_ms, so none is set.
          signal,
          // Exactly one upstream call: no retry on 408/5XX/429, so Retry-After can never stretch a request.
          retries: { strategy: "none" },
        },
      );
      return { status: result.status, steps: result.steps };
    }, GEMINI_TIMEOUT_MS);
}
