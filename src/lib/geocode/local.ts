import { getAllPureGasStations } from "@/lib/data/pure-gas";
import { toRegionCode } from "@/lib/data/regions";
import type { GeocodeSuggestion } from "@/lib/geocode/providers";

interface Place {
  city: string;
  state: string;
  latSum: number;
  lngSum: number;
  count: number;
}

let places: Place[] | null = null;

function getPlaces(): Place[] {
  if (places) return places;
  const byKey = new Map<string, Place>();
  for (const { city, state, lat, lng } of getAllPureGasStations()) {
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
  places = [...byKey.values()].sort((a, b) => b.count - a.count);
  return places;
}

/**
 * Cities known from the station list, for when no geocoding service answers.
 * Accepts "Austin", "austin tx" and "Austin, Texas".
 */
export function searchLocalPlaces(query: string): GeocodeSuggestion[] {
  const text = query.trim().toLowerCase().replace(/\s+/g, " ");
  if (text.length < 2) return [];

  const candidates: { city: string; state?: string }[] = [{ city: text }];
  const comma = text.match(/^(.+?)\s*,\s*([^,]+)$/);
  const words = text.match(/^(.+) ([a-z]{2})$/);
  const split = comma ?? words;
  if (split) candidates.unshift({ city: split[1], state: toRegionCode(split[2]) });

  for (const { city, state } of candidates) {
    const matches = getPlaces().filter(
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
