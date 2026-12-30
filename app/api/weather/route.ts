import { CACHE_CONTROL, describeError, getWeather } from "@/lib/weather";
import type { WeatherResponse } from "@/types/weather";

// Per-visitor data read from request headers: never prerender, never share at build time.
export const dynamic = "force-dynamic";

const UNAVAILABLE: WeatherResponse = { status: "unavailable" };

// The answer depends on the visitor, so no cache may keep it: `private` keeps Vercel's CDN
// from handing one visitor's city to the next, `no-store` stops the browser too. No `Vary`:
// browsers never send the geolocation headers, so it would promise nothing real.
function toResponse(body: WeatherResponse): Response {
  return Response.json(body, {
    status: 200,
    headers: {
      "Cache-Control": CACHE_CONTROL,
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex",
    },
  });
}

async function resolveBody(request: Request): Promise<WeatherResponse> {
  try {
    return await getWeather(request);
  } catch (error) {
    console.warn("[weather] route failed:", describeError(error));
    return UNAVAILABLE;
  }
}

export async function GET(request: Request): Promise<Response> {
  return toResponse(await resolveBody(request));
}
