import { parseCoordinate } from "@/lib/utils/params";

export interface RouteEndpoints {
  origin: { lat: number; lng: number };
  dest: { lat: number; lng: number };
  /** "Austin → Dallas", when the endpoints came from a search. */
  label?: string;
}

export function parseRouteParams(
  params: URLSearchParams
): RouteEndpoints | null {
  // Number(null) is 0, so absent params must be told apart from real zeros.
  const olat = parseCoordinate(params.get("olat"), "lat");
  const olng = parseCoordinate(params.get("olng"), "lng");
  const dlat = parseCoordinate(params.get("dlat"), "lat");
  const dlng = parseCoordinate(params.get("dlng"), "lng");

  if (olat == null || olng == null || dlat == null || dlng == null) {
    return null;
  }

  return {
    origin: { lat: olat, lng: olng },
    dest: { lat: dlat, lng: dlng },
  };
}

export function buildRouteShareUrl(
  endpoints: RouteEndpoints,
  origin = "https://ethanol-free-gas.vercel.app"
): string {
  const params = new URLSearchParams({
    olat: String(endpoints.origin.lat),
    olng: String(endpoints.origin.lng),
    dlat: String(endpoints.dest.lat),
    dlng: String(endpoints.dest.lng),
  });
  return `${origin}/?${params.toString()}`;
}
