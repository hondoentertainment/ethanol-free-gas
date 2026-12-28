import { unstable_rethrow } from "next/navigation";
import {
  fetchRouteWithMapbox,
  fetchRouteWithOsrm,
} from "@/lib/route/providers";
import {
  enrichStation,
  parseClassification,
} from "@/lib/data/stations";
import {
  getAllPureGasStations,
  isPureGasDataAvailable,
} from "@/lib/data/pure-gas";
import { ALL_DEMO_STATIONS } from "@/lib/data/seed-stations";
import { markDatabaseDown, shouldTryDatabase } from "@/lib/data/database-status";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type {
  Station,
  StationClassification,
  StationWithMeta,
  Verification,
} from "@/lib/types/station";
import { reportError } from "@/lib/observability/report";
import { toRegionCode } from "@/lib/data/regions";
import {
  boundingBox,
  boundsFromPoints,
  haversineMiles,
  type GeoBounds,
} from "@/lib/utils/geo";
import {
  createRouteLocator,
  padBounds,
  sortStationsForDisplay,
  type LatLng,
} from "@/lib/utils/route";

/**
 * Columns needed to render the map + list + bottom sheet. Excludes heavy or
 * detail-only fields (notes, source_url, hours, timestamps) to shrink the
 * payload — especially important for the "all stations" (up to 20k rows) load.
 */
const STATION_LIST_COLUMNS =
  "id,name,address,city,state,zip,country,lat,lng,classification,fuel_type,ethanol_percent,phone,is_premium,is_sponsored";

export interface StationQueryParams {
  q?: string;
  zip?: string;
  city?: string;
  state?: string;
  classification?: StationClassification | null;
  lat?: number | null;
  lng?: number | null;
  radius?: number;
  limit?: number;
  routePolyline?: LatLng[];
  corridorMiles?: number;
  all?: boolean;
}

export type StationSource = "supabase" | "pure-gas" | "demo";

export interface StationQueryResult {
  stations: StationWithMeta[];
  source: StationSource;
  /** False when a database failure left out data, so it must not be cached long. */
  complete: boolean;
}

const MAX_RESULTS = 20000;
const PAGE_SIZE = 1000;
/** Cap simultaneous PostgREST requests. */
const CONCURRENCY = 6;
/** A paused or unreachable database should fall back quickly, not hang. */
const QUERY_TIMEOUT_MS = 8000;

/** PostgREST `or=` syntax gives these characters meaning, so drop them. */
export function sanitizeSearchText(value: string): string {
  return value.replace(/[,()"\\%*:]/g, " ").replace(/\s+/g, " ").trim();
}

function getCenter(params: StationQueryParams): LatLng | undefined {
  return params.lat != null && params.lng != null
    ? { lat: params.lat, lng: params.lng }
    : undefined;
}

/**
 * Adds distances, drops stations outside the radius or route corridor, sorts,
 * and only then applies the limit, so a limit always keeps the best matches.
 */
export function refineStations(
  stations: StationWithMeta[],
  params: StationQueryParams,
  radius: number,
  limit: number
): StationWithMeta[] {
  const center = getCenter(params);
  let results = stations;

  if (params.routePolyline?.length) {
    const locate = createRouteLocator(
      params.routePolyline,
      params.corridorMiles ?? 5
    );
    results = results.flatMap((station) => {
      const position = locate(station);
      return position
        ? [
            {
              ...station,
              distance_from_route_miles: position.distance,
              route_mile: position.mile,
            },
          ]
        : [];
    });
  } else if (center) {
    results = results.map((station) => ({
      ...station,
      distance_miles: haversineMiles(
        center.lat,
        center.lng,
        station.lat,
        station.lng
      ),
    }));
    if (!params.all) {
      results = results.filter((s) => s.distance_miles! <= radius);
    }
  }

  return sortStationsForDisplay(results).slice(0, limit);
}

function filterLocalStations(params: StationQueryParams): StationWithMeta[] {
  const q = params.q?.trim().toLowerCase();
  const zip = params.zip?.trim();
  const city = params.city?.trim().toLowerCase();
  const state = params.state ? toRegionCode(params.state) : undefined;
  const pool = isPureGasDataAvailable()
    ? getAllPureGasStations()
    : ALL_DEMO_STATIONS;

  return pool.filter(
    (s) =>
      (!params.classification || s.classification === params.classification) &&
      (!zip || s.zip?.startsWith(zip)) &&
      (!city || s.city.toLowerCase().includes(city)) &&
      (!state || s.state === state) &&
      (!q ||
        s.name.toLowerCase().includes(q) ||
        s.address.toLowerCase().includes(q) ||
        s.city.toLowerCase().includes(q) ||
        s.zip?.toLowerCase().includes(q))
  );
}

function searchBounds(
  params: StationQueryParams,
  radius: number
): GeoBounds | null {
  if (params.routePolyline?.length) {
    return padBounds(
      boundsFromPoints(params.routePolyline)!,
      params.corridorMiles ?? 5
    );
  }
  const center = getCenter(params);
  return center && !params.all
    ? boundingBox(center.lat, center.lng, radius)
    : null;
}

type PageResult = {
  data: unknown[] | null;
  count?: number | null;
  error: { message: string } | null;
};

/**
 * Fetches every matching row. PostgREST caps a response at 1000 rows whatever
 * limit is asked for, so read the count with page one, then the rest in parallel.
 */
async function fetchAllPages<T>(
  fetchPage: (
    from: number,
    to: number,
    withCount: boolean
  ) => PromiseLike<PageResult>,
  max: number
): Promise<T[]> {
  const first = await fetchPage(0, Math.min(PAGE_SIZE, max) - 1, true);
  if (first.error) throw new Error(first.error.message);
  const rows = [...((first.data ?? []) as T[])];
  const total = Math.min(first.count ?? rows.length, max);

  const starts: number[] = [];
  for (let from = PAGE_SIZE; from < total; from += PAGE_SIZE) starts.push(from);
  for (let i = 0; i < starts.length; i += CONCURRENCY) {
    const pages = await Promise.all(
      starts
        .slice(i, i + CONCURRENCY)
        .map((from) =>
          fetchPage(from, Math.min(from + PAGE_SIZE, total) - 1, false)
        )
    );
    for (const { data, error } of pages) {
      if (error) throw new Error(error.message);
      rows.push(...((data ?? []) as T[]));
    }
  }
  return rows;
}

/** Reports for the given stations, newest first. */
async function fetchVerifications(
  supabase: Awaited<ReturnType<typeof createClient>>,
  stations: StationWithMeta[]
): Promise<Verification[]> {
  // Very large .in() lists produce an oversized URL, so past a threshold read
  // the much smaller verifications table instead and match in memory.
  const VERIFICATION_IN_LIMIT = 300;
  const ids =
    stations.length <= VERIFICATION_IN_LIMIT ? stations.map((s) => s.id) : null;
  return fetchAllPages<Verification>(
    (from, to, withCount) => {
      let query = supabase
        .from("verifications")
        .select(
          "station_id,status,created_at,notes",
          withCount ? { count: "exact" } : undefined
        )
        .order("created_at", { ascending: false })
        .order("id", { ascending: true });
      if (ids) query = query.in("station_id", ids);
      return query
        .range(from, to)
        .retry(false)
        .abortSignal(AbortSignal.timeout(QUERY_TIMEOUT_MS));
    },
    100000
  );
}

async function queryDatabase(
  params: StationQueryParams,
  radius: number,
  limit: number
): Promise<Omit<StationQueryResult, "source">> {
  const supabase = await createClient();
  const bounds = searchBounds(params, radius);
  const q = params.q ? sanitizeSearchText(params.q) : "";

  const rows = await fetchAllPages<Station>((from, to, withCount) => {
    let query = supabase
      .from("stations")
      .select(STATION_LIST_COLUMNS, withCount ? { count: "exact" } : undefined)
      .order("id", { ascending: true });

    if (params.classification) {
      query = query.eq("classification", params.classification);
    }
    if (params.zip) query = query.ilike("zip", `${params.zip}%`);
    if (params.city) query = query.ilike("city", `%${params.city}%`);
    if (params.state) query = query.ilike("state", toRegionCode(params.state));
    if (q) {
      query = query.or(
        `name.ilike.%${q}%,address.ilike.%${q}%,city.ilike.%${q}%,zip.ilike.%${q}%`
      );
    }
    if (bounds) {
      query = query
        .gte("lat", bounds.minLat)
        .lte("lat", bounds.maxLat)
        .gte("lng", bounds.minLng)
        .lte("lng", bounds.maxLng);
    }
    return query
      .range(from, to)
      .retry(false)
      .abortSignal(AbortSignal.timeout(QUERY_TIMEOUT_MS));
    // Distance can only be ranked here, so a geographic search needs every row
    // in its box. Applying the limit in the query would return arbitrary ones.
  }, bounds ? MAX_RESULTS : limit);

  const stations = refineStations(
    rows.map((row) => enrichStation(row, [])),
    params,
    radius,
    limit
  );
  if (stations.length === 0) return { stations, complete: true };

  let verifications: Verification[];
  try {
    verifications = await fetchVerifications(supabase, stations);
  } catch (error) {
    // Live listings without their reports beat falling back to bundled data.
    unstable_rethrow(error);
    reportError(error, { query: "verifications" });
    return { stations, complete: false };
  }

  const byStation = new Map<string, Verification[]>();
  for (const verification of verifications) {
    const list = byStation.get(verification.station_id);
    if (list) list.push(verification);
    else byStation.set(verification.station_id, [verification]);
  }
  return {
    stations: stations.map((station) => {
      const list = byStation.get(station.id);
      return list ? enrichStation(station, list) : station;
    }),
    complete: true,
  };
}

/**
 * Queries the database, or the station list bundled with the app when the
 * database is not configured or cannot be reached.
 */
export async function queryStationsWithSource(
  params: StationQueryParams
): Promise<StationQueryResult> {
  const radius = Math.min(Math.max(params.radius ?? 25, 1), 100);
  const limit = Math.min(
    Math.max(params.limit ?? (params.all ? MAX_RESULTS : 50), 1),
    MAX_RESULTS
  );

  if (shouldTryDatabase()) {
    try {
      return {
        ...(await queryDatabase(params, radius, limit)),
        source: "supabase",
      };
    } catch (error) {
      unstable_rethrow(error);
      if (!isPureGasDataAvailable()) throw error;
      markDatabaseDown();
      reportError(error, { fallback: "pure-gas" });
    }
  }

  return {
    stations: refineStations(filterLocalStations(params), params, radius, limit),
    source: isPureGasDataAvailable() ? "pure-gas" : "demo",
    complete: !isSupabaseConfigured(),
  };
}

export async function queryStations(
  params: StationQueryParams
): Promise<StationWithMeta[]> {
  return (await queryStationsWithSource(params)).stations;
}

export async function fetchMapboxRoute(
  origin: LatLng,
  destination: LatLng
): Promise<LatLng[]> {
  const token = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;
  if (token) {
    return fetchRouteWithMapbox(origin, destination, token);
  }
  return fetchRouteWithOsrm(origin, destination);
}

export function parseClassificationFromRequest(
  value: string | null
): StationClassification | null {
  return parseClassification(value);
}
