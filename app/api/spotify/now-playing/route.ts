import { describeError, getNowPlaying } from "@/lib/spotify";
import type { NowPlayingResult } from "@/lib/spotify";

// Personal, live data: never let Next prerender this at build time.
export const dynamic = "force-dynamic";

const FALLBACK: NowPlayingResult = {
  body: { status: "unavailable" },
  cacheControl: "public, max-age=0, s-maxage=10",
};

function toResponse({ body, cacheControl }: NowPlayingResult): Response {
  return Response.json(body, {
    status: 200,
    headers: {
      "Cache-Control": cacheControl,
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex",
    },
  });
}

async function resolveResult(): Promise<NowPlayingResult> {
  try {
    return await getNowPlaying();
  } catch (error) {
    console.warn("[spotify] route failed:", describeError(error));
    return FALLBACK;
  }
}

export async function GET(): Promise<Response> {
  return toResponse(await resolveResult());
}
