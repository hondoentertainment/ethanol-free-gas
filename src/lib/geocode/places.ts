import { toRegionCode } from "@/lib/data/regions";
import type { GeocodeSuggestion } from "@/lib/geocode/providers";

type PlaceSource = { city: string; state: string; lat: number; lng: number };

export interface Place {
  city: string;
  state: string;
  latSum: number;
  lngSum: number;
  count: number;
}

/** The cities in a station list, with the most stations first. */
export function listPlaces(stations: PlaceSource[]): Place[] {
  const byKey = new Map<string, Place>();
  for (const { city, state, lat, lng } of stations) {
    if (!city) continue;
    const key = `${city.toLowerCase()}|${state}`;
    const place = byKey.get(key);
    if (place) {
      place.latSum += lat;
      place.lngSum += lng;
      place.count += 1;
    } else {
      byKey.set(key, { city, state, latSum: lat, lngSum: lng, count: 1 });
    }
  }
  return [...byKey.values()].sort((a, b) => b.count - a.count);
}

/**
 * Cities known from the station list, for when no geocoding service answers
 * or the browser is offline. ZIP codes are not in the list, so can't be found.
 * Accepts "Austin", "austin tx" and "Austin, Texas".
 */
export function searchPlaces(
  places: Place[],
  query: string
): GeocodeSuggestion[] {
  const text = query.trim().toLowerCase().replace(/\s+/g, " ");
  if (text.length < 2) return [];

  const candidates: { city: string; state?: string }[] = [{ city: text }];
  const comma = text.match(/^(.+?)\s*,\s*([^,]+)$/);
  const words = text.match(/^(.+) ([a-z]{2})$/);
  const split = comma ?? words;
  if (split) candidates.unshift({ city: split[1], state: toRegionCode(split[2]) });

  for (const { city, state } of candidates) {
    const matches = places.filter(
      (place) =>
        place.city.toLowerCase().startsWith(city) &&
        (!state || place.state === state)
    );
    if (matches.length === 0) continue;
    const isExact = (place: Place) => place.city.toLowerCase() === city;
    return matches
      .sort((a, b) => Number(isExact(b)) - Number(isExact(a)) || b.count - a.count)
      .slice(0, 6)
      .map((place) => ({
        id: `local-${place.city}-${place.state}`,
        label: `${place.city}, ${place.state}`,
        lat: place.latSum / place.count,
        lng: place.lngSum / place.count,
        city: place.city,
        state: place.state,
        place_type: "place",
      }));
  }
  return [];
}
