import {
  geocodeWithMapbox,
  geocodeWithNominatim,
} from "@/lib/geocode/providers";
import { searchLocalPlaces } from "@/lib/geocode/local";
import { reportError } from "@/lib/observability/report";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest) {
  const limited = await enforceRateLimit(request, {
    name: "geocode",
    requests: 60,
    windowSeconds: 60,
  });
  if (limited) return limited;

  const q = request.nextUrl.searchParams.get("q")?.trim();

  if (!q || q.length < 2) {
    return NextResponse.json({ suggestions: [] });
  }

  const token = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;
  const providers = [
    ...(token ? [() => geocodeWithMapbox(q, token)] : []),
    () => geocodeWithNominatim(q),
  ];

  let answered = false;
  for (const geocode of providers) {
    try {
      const suggestions = await geocode();
      answered = true;
      if (suggestions.length > 0) return NextResponse.json({ suggestions });
    } catch (error) {
      reportError(error);
    }
  }

  const suggestions = searchLocalPlaces(q);
  if (answered || suggestions.length > 0) {
    return NextResponse.json({ suggestions });
  }
  return NextResponse.json(
    { error: "Location search is unavailable right now", suggestions: [] },
    { status: 502 }
  );
}
