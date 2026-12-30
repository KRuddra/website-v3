import { createChatRateLimiter } from "@/lib/chatRateLimit";
import { createChatHandler, disabledResponse } from "@/lib/claudeChatApi";
import { createGeminiInteraction } from "@/lib/geminiInteractions";
import { getGeminiApiKey, isGenAiDebugEnabled, isRunningOnVercel } from "@/lib/env";

// Per-visitor and keyed: never prerender or cache.
export const dynamic = "force-dynamic";

// Module scope so the counters survive between requests on the same server instance.
const limiter = createChatRateLimiter();

export async function POST(request: Request): Promise<Response> {
  const log = (line: string): void => console.warn(line);
  // Checked on every request: with this variable set the SDK would print the API key.
  if (isGenAiDebugEnabled()) return disabledResponse(log, "chat disabled because GOOGLE_GENAI_DEBUG is set");
  const apiKey = getGeminiApiKey();
  const handle = createChatHandler({
    apiKey,
    // Without a key the handler answers 503 before it would ever call this.
    createInteraction: apiKey ? createGeminiInteraction(apiKey) : () => Promise.reject(new Error("no API key")),
    limiter,
    now: Date.now,
    log,
    trustForwardedFor: isRunningOnVercel(),
  });
  return handle(request);
}
