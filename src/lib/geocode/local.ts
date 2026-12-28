import { getAllPureGasStations } from "@/lib/data/pure-gas";
import { listPlaces, searchPlaces, type Place } from "@/lib/geocode/places";
import type { GeocodeSuggestion } from "@/lib/geocode/providers";

let places: Place[] | null = null;

/** Place search over the bundled station list. Server only. */
export function searchLocalPlaces(query: string): GeocodeSuggestion[] {
  places ??= listPlaces(getAllPureGasStations());
  return searchPlaces(places, query);
}
