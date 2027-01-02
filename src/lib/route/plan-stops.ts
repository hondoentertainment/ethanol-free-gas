import type { StationWithMeta } from "@/lib/types/station";
import { haversineMiles } from "@/lib/utils/geo";
import { isNegativeListingStatus } from "@/lib/utils/listing-status";
import type { LatLng } from "@/lib/utils/route";

export interface PlannedStop {
  station: StationWithMeta;
  mile: number;
  /** Miles driven since the last fill-up, detours included. */
  legMiles: number;
}

/** A stretch with no station close enough for the chosen range. */
export interface FuelGap {
  fromMile: number;
  toMile: number;
  /** Miles between the fill-ups on either side, detours included. */
  miles: number;
}

export interface FuelPlan {
  stops: PlannedStop[];
  gaps: FuelGap[];
  totalMiles: number;
}

/** Among the farthest reachable stations, prefer a short detour over this share of range. */
const DETOUR_WINDOW = 0.15;

export function routeMiles(polyline: LatLng[]): number {
  let miles = 0;
  for (let i = 1; i < polyline.length; i++) {
    const a = polyline[i - 1];
    const b = polyline[i];
    miles += haversineMiles(a.lat, a.lng, b.lat, b.lng);
  }
  return miles;
}

/**
 * Picks fill-ups for a route, leaving with a full tank and never driving more
 * than `rangeMiles` between them where the stations allow it. Going as far as
 * possible each time keeps the stops few. Where no station is in range, the
 * stretch is reported as a gap and planning goes on from the next station.
 */
export function planFuelStops(
  stations: StationWithMeta[],
  totalMiles: number,
  rangeMiles: number
): FuelPlan {
  const candidates = stations
    .filter((s) => s.route_mile != null && !isNegativeListingStatus(s.listing_status))
    .map((station) => ({
      station,
      mile: station.route_mile!,
      detour: station.distance_from_route_miles ?? 0,
    }))
    .sort((a, b) => a.mile - b.mile);

  const stops: PlannedStop[] = [];
  const gaps: FuelGap[] = [];
  let mile = 0;
  let detour = 0;

  while (totalMiles - mile + detour > rangeMiles) {
    const ahead = candidates
      .filter((c) => c.mile > mile)
      .map((c) => ({ ...c, legMiles: c.mile - mile + detour + c.detour }));
    const reachable = ahead.filter((c) => c.legMiles <= rangeMiles);

    let next = reachable.at(-1);
    if (next) {
      const earliest = next.mile - rangeMiles * DETOUR_WINDOW;
      for (const option of reachable) {
        // A stop near the start would only add a fill-up, so stay in the window.
        if (option.mile >= earliest && option.detour < next.detour) next = option;
      }
    } else {
      next = ahead[0];
      gaps.push({
        fromMile: mile,
        toMile: next?.mile ?? totalMiles,
        miles: next?.legMiles ?? totalMiles - mile + detour,
      });
      if (!next) break;
    }

    stops.push({ station: next.station, mile: next.mile, legMiles: next.legMiles });
    mile = next.mile;
    detour = next.detour;
  }

  return { stops, gaps, totalMiles };
}

/** Google Maps links take at most nine waypoints. */
export const MAX_MAP_STOPS = 9;

export function googleMapsTripUrl(
  origin: LatLng,
  dest: LatLng,
  stops: PlannedStop[]
): string {
  const point = ({ lat, lng }: LatLng) => `${lat},${lng}`;
  const params = new URLSearchParams({
    api: "1",
    origin: point(origin),
    destination: point(dest),
    travelmode: "driving",
  });
  const waypoints = stops.slice(0, MAX_MAP_STOPS).map((s) => point(s.station));
  if (waypoints.length) params.set("waypoints", waypoints.join("|"));
  return `https://www.google.com/maps/dir/?${params}`;
}
