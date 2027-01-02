import type { SearchFilters } from "@/components/search/SearchBar";
import { toRegionCode } from "@/lib/data/regions";
import type { StationWithMeta } from "@/lib/types/station";
import { haversineMiles } from "@/lib/utils/geo";
import { isNegativeListingStatus } from "@/lib/utils/listing-status";
import { hasOctane } from "@/lib/utils/octane";
import { sortStationsForDisplay } from "@/lib/utils/route";

export const NEARBY_RADIUS_MILES = 50;

export interface SearchPlace {
  lat: number;
  lng: number;
  label: string;
}

export interface MapFilterOptions {
  filters: SearchFilters;
  /** A picked city, ZIP, or address: show what is near it, not text matches. */
  place: SearchPlace | null;
  userLocation: { lat: number; lng: number } | null;
  nearbyOnly: boolean;
  hideInactive: boolean;
}

export function filterStations(
  stations: StationWithMeta[],
  { filters, place, userLocation, nearbyOnly, hideInactive }: MapFilterOptions
): StationWithMeta[] {
  const q = place ? "" : filters.q.trim().toLowerCase();
  const city = filters.city.trim().toLowerCase();
  const state = filters.state.trim() ? toRegionCode(filters.state) : "";

  let results = stations.filter(
    (s) =>
      (!hideInactive || !isNegativeListingStatus(s.listing_status)) &&
      (!filters.classification || s.classification === filters.classification) &&
      (!filters.minOctane || hasOctane(s.fuel_type, filters.minOctane)) &&
      (!city || s.city.toLowerCase().includes(city)) &&
      (!state || s.state === state) &&
      (!q ||
        s.name.toLowerCase().includes(q) ||
        s.address.toLowerCase().includes(q) ||
        s.city.toLowerCase().includes(q) ||
        `${s.city}, ${s.state}`.toLowerCase().includes(q) ||
        s.zip?.toLowerCase().startsWith(q))
  );

  const center = place ?? userLocation;
  if (center) {
    results = results.map((station) => ({
      ...station,
      distance_miles: haversineMiles(
        center.lat,
        center.lng,
        station.lat,
        station.lng
      ),
    }));
    if (place || nearbyOnly) {
      results = results.filter((s) => s.distance_miles! <= NEARBY_RADIUS_MILES);
    }
  }

  return sortStationsForDisplay(results);
}
