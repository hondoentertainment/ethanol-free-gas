import { boundsFromPoints, haversineMiles, type GeoBounds } from "@/lib/utils/geo";

export interface LatLng {
  lat: number;
  lng: number;
}

export interface RoutePosition {
  /** Shortest distance from the point to the route. */
  distance: number;
  /** How far along the route that closest point is, from the origin. */
  mile: number;
}

const POINTS_PER_CHUNK = 64;
const MILES_PER_DEGREE_LAT = 69;

/**
 * Returns a function locating points relative to a route. Points farther than
 * `maxMiles` return null. The route is split into chunks with bounding boxes so
 * a long route (thousands of vertices) can be checked against many stations.
 */
export function createRouteLocator(
  polyline: LatLng[],
  maxMiles: number
): (point: LatLng) => RoutePosition | null {
  const route = polyline.length === 1 ? [polyline[0], polyline[0]] : polyline;
  const miles = [0];
  for (let i = 1; i < route.length; i++) {
    miles.push(
      miles[i - 1] +
        haversineMiles(route[i - 1].lat, route[i - 1].lng, route[i].lat, route[i].lng)
    );
  }

  const chunks: (GeoBounds & { start: number; end: number })[] = [];
  for (let start = 0; start < route.length - 1; start += POINTS_PER_CHUNK) {
    const end = Math.min(start + POINTS_PER_CHUNK, route.length - 1);
    const bounds = boundsFromPoints(route.slice(start, end + 1))!;
    chunks.push({ ...padBounds(bounds, maxMiles), start, end });
  }

  return (point) => {
    let best: RoutePosition | null = null;
    for (const chunk of chunks) {
      if (
        point.lat < chunk.minLat ||
        point.lat > chunk.maxLat ||
        point.lng < chunk.minLng ||
        point.lng > chunk.maxLng
      ) {
        continue;
      }
      for (let i = chunk.start; i < chunk.end; i++) {
        const { distance, t } = closestOnSegment(point, route[i], route[i + 1]);
        if (distance <= maxMiles && (!best || distance < best.distance)) {
          best = { distance, mile: miles[i] + t * (miles[i + 1] - miles[i]) };
        }
      }
    }
    return best;
  };
}

/** Grows bounds by a distance in miles on every side. */
export function padBounds(bounds: GeoBounds, miles: number): GeoBounds {
  const latPad = miles / MILES_PER_DEGREE_LAT;
  const widestLat = Math.min(
    Math.max(Math.abs(bounds.minLat), Math.abs(bounds.maxLat)) + latPad,
    89
  );
  const lngPad = latPad / Math.cos((widestLat * Math.PI) / 180);
  return {
    minLat: bounds.minLat - latPad,
    maxLat: bounds.maxLat + latPad,
    minLng: bounds.minLng - lngPad,
    maxLng: bounds.maxLng + lngPad,
  };
}

/** Distance in miles from a point to a polyline (sequence of lat/lng). */
export function distanceToPolylineMiles(
  point: LatLng,
  polyline: LatLng[]
): number {
  if (polyline.length === 0) return Infinity;
  return createRouteLocator(polyline, Infinity)(point)?.distance ?? Infinity;
}

function closestOnSegment(
  p: LatLng,
  a: LatLng,
  b: LatLng
): { distance: number; t: number } {
  const latScale = Math.cos((((a.lat + b.lat + p.lat) / 3) * Math.PI) / 180);
  const dx = (b.lng - a.lng) * latScale;
  const dy = b.lat - a.lat;
  const lengthSquared = dx * dx + dy * dy;
  const t =
    lengthSquared === 0
      ? 0
      : Math.max(
          0,
          Math.min(
            1,
            ((p.lng - a.lng) * latScale * dx + (p.lat - a.lat) * dy) / lengthSquared
          )
        );
  return {
    distance: haversineMiles(
      p.lat,
      p.lng,
      a.lat + t * (b.lat - a.lat),
      a.lng + t * (b.lng - a.lng)
    ),
    t,
  };
}

export function decodeMapboxPolyline(
  coordinates: [number, number][]
): LatLng[] {
  return coordinates.map(([lng, lat]) => ({ lat, lng }));
}

/** Featured listings first, then nearest (or, on a route, first reached). */
export function sortStationsForDisplay<T extends {
  is_premium?: boolean;
  is_sponsored?: boolean;
  distance_miles?: number;
  distance_from_route_miles?: number;
  route_mile?: number;
}>(stations: T[]): T[] {
  return [...stations].sort((a, b) => {
    const aFeatured = (a.is_premium ? 2 : 0) + (a.is_sponsored ? 1 : 0);
    const bFeatured = (b.is_premium ? 2 : 0) + (b.is_sponsored ? 1 : 0);
    if (aFeatured !== bFeatured) return bFeatured - aFeatured;

    const aDist = a.route_mile ?? a.distance_miles ?? Infinity;
    const bDist = b.route_mile ?? b.distance_miles ?? Infinity;
    // Infinity - Infinity is NaN, which would make the sort order undefined.
    return aDist === bDist ? 0 : aDist - bDist;
  });
}
