import {
  fetchMapboxRoute,
  parseClassificationFromRequest,
  queryStationsWithSource,
} from "@/lib/data/query-stations";
import { reportError } from "@/lib/observability/report";
import { clampedNumber, parseCoordinate } from "@/lib/utils/params";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest) {
  const limited = await enforceRateLimit(request, {
    name: "route",
    requests: 40,
    windowSeconds: 60,
  });
  if (limited) return limited;

  const { searchParams } = request.nextUrl;

  const originLat = parseCoordinate(searchParams.get("origin_lat"), "lat");
  const originLng = parseCoordinate(searchParams.get("origin_lng"), "lng");
  const destLat = parseCoordinate(searchParams.get("dest_lat"), "lat");
  const destLng = parseCoordinate(searchParams.get("dest_lng"), "lng");
  const corridorMiles = clampedNumber(searchParams.get("corridor"), 5, 1, 25);

  if (
    originLat == null ||
    originLng == null ||
    destLat == null ||
    destLng == null
  ) {
    return NextResponse.json(
      {
        error:
          "origin_lat, origin_lng, dest_lat, and dest_lng are required coordinates",
      },
      { status: 400 }
    );
  }

  let routePolyline;
  try {
    routePolyline = await fetchMapboxRoute(
      { lat: originLat, lng: originLng },
      { lat: destLat, lng: destLng }
    );
  } catch (error) {
    reportError(error);
    return NextResponse.json(
      { error: "Couldn't find a driving route between those places. Try again." },
      { status: 502 }
    );
  }

  try {
    const { stations, source } = await queryStationsWithSource({
      classification: parseClassificationFromRequest(
        searchParams.get("classification")
      ),
      routePolyline,
      corridorMiles,
      // In route order, so a low limit would cut off the far end of the trip.
      limit: 3000,
    });

    return NextResponse.json({
      stations,
      count: stations.length,
      source,
      route: routePolyline,
      corridor_miles: corridorMiles,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to search route",
      },
      { status: 500 }
    );
  }
}
