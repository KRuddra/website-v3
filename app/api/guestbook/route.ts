import { createRateLimiter } from "@/lib/chatRateLimit";
import { createDailyPass } from "@/lib/dailyPass";
import { getGeminiApiKey, getSupabaseSecretKey, getSupabaseUrl, isGenAiDebugEnabled, isRunningOnVercel } from "@/lib/env";
import { createGeminiInteraction } from "@/lib/geminiInteractions";
import { createGuestbookHandlers, POSTS_PER_VISITOR, POSTS_TOTAL } from "@/lib/guestbookApi";
import type { GuestbookHandlerDeps } from "@/lib/guestbookApi";
import { createModerator } from "@/lib/guestbookModeration";
import type { Moderator } from "@/lib/guestbookModeration";
import { createSupabaseGuestbookStore } from "@/lib/guestbookStore";
import type { GuestbookStore } from "@/lib/guestbookStore";

// Live data and per-visitor limits: never prerender or cache.
export const dynamic = "force-dynamic";

// Module scope so the counters survive between requests on the same server instance.
const limiter = createRateLimiter({ perVisitor: POSTS_PER_VISITOR, total: POSTS_TOTAL });
// One published entry per visitor per day; attempts that are refused or fail do not use it up.
const dailyPass = createDailyPass();

function configuredStore(url: string | undefined, secretKey: string | undefined): GuestbookStore | undefined {
  return url && secretKey ? createSupabaseGuestbookStore(url, secretKey) : undefined;
}

function configuredModerator(apiKey: string | undefined): { moderate: Moderator | undefined; reason: string } {
  // Checked on every request: with this variable set the SDK would print the API key.
  if (isGenAiDebugEnabled()) return { moderate: undefined, reason: "posting disabled because GOOGLE_GENAI_DEBUG is set" };
  if (!apiKey) return { moderate: undefined, reason: "no Gemini API key" };
  return { moderate: createModerator(createGeminiInteraction(apiKey)), reason: "" };
}

function buildDeps(): GuestbookHandlerDeps {
  const apiKey = getGeminiApiKey();
  const secretKey = getSupabaseSecretKey();
  const { moderate, reason } = configuredModerator(apiKey);
  return {
    store: configuredStore(getSupabaseUrl(), secretKey),
    moderate,
    moderationOffReason: reason,
    limiter,
    dailyPass,
    now: Date.now,
    log: (line) => console.warn(line),
    trustForwardedFor: isRunningOnVercel(),
    secrets: [apiKey, secretKey].filter((value): value is string => value !== undefined),
  };
}

export async function GET(request: Request): Promise<Response> {
  return createGuestbookHandlers(buildDeps()).get(request);
}

export async function POST(request: Request): Promise<Response> {
  return createGuestbookHandlers(buildDeps()).post(request);
}
