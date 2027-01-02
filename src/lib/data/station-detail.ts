import { findPureGasStation, PURE_GAS_ID_PREFIX, usefulNote } from "@/lib/data/pure-gas";
import { enrichStation, MOCK_STATIONS } from "@/lib/data/stations";
import { markDatabaseDown, shouldTryDatabase } from "@/lib/data/database-status";
import { reportError } from "@/lib/observability/report";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type { Station, StationWithMeta, Verification } from "@/lib/types/station";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}

/**
 * Matches a station by database id, or by a bundled "pg-123" id, so links
 * shared while the app was on bundled data still resolve to the live listing.
 */
export function stationIdFilter(id: string): Record<string, string> {
  return id.startsWith(PURE_GAS_ID_PREFIX)
    ? {
        source: "pure-gas.org",
        external_id: id.slice(PURE_GAS_ID_PREFIX.length),
      }
    : { id };
}

/** The database id behind a station link, or null when it is not listed there. */
export async function resolveStationId(
  supabase: Awaited<ReturnType<typeof createClient>>,
  id: string
): Promise<{ id: string | null; error: string | null }> {
  if (isUuid(id)) return { id, error: null };
  if (!id.startsWith(PURE_GAS_ID_PREFIX)) return { id: null, error: null };
  const { data, error } = await supabase
    .from("stations")
    .select("id")
    .match(stationIdFilter(id))
    .maybeSingle();
  return { id: data?.id ?? null, error: error?.message ?? null };
}

export interface StationPhoto {
  id: string;
  url: string;
  created_at?: string;
}

export interface StationDetail {
  station: StationWithMeta;
  verifications: Verification[];
  photos: StationPhoto[];
}

/**
 * Server-side fetch for a single station with its verifications and photos.
 * Shared by the `/station/[id]` page (for SSR metadata + JSON-LD) and the
 * `/api/stations/[id]` route so the two never drift apart.
 *
 * Returns `null` when the station does not exist (callers map this to a 404).
 */
export async function getStationDetail(id: string): Promise<StationDetail | null> {
  const mock = MOCK_STATIONS.find((s) => s.id === id);
  if (mock) {
    return { station: mock, verifications: [], photos: [] };
  }

  const bundled = findPureGasStation(id);
  const bundledDetail = bundled && {
    station: bundled,
    verifications: [],
    photos: [],
  };

  if (!isSupabaseConfigured()) return bundledDetail;
  if (!bundled && !isUuid(id)) return null;

  if (bundledDetail && !shouldTryDatabase()) return bundledDetail;

  const supabase = await createClient();

  const { data: station, error } = await supabase
    .from("stations")
    .select("*")
    .match(stationIdFilter(id))
    .retry(false)
    .abortSignal(AbortSignal.timeout(8000))
    .maybeSingle();

  if (error) {
    if (bundledDetail) {
      markDatabaseDown();
      return bundledDetail;
    }
    throw new Error(error.message);
  }
  if (!station) return bundledDetail;

  const [{ data: verifications, error: verificationError }, { data: photos }] =
    await Promise.all([
      supabase
        .from("verifications")
        .select("*")
        .eq("station_id", station.id)
        .order("created_at", { ascending: false })
        .limit(10),
      supabase
        .from("photos")
        .select("id, url, created_at")
        .eq("station_id", station.id)
        .order("created_at", { ascending: false })
        .limit(12),
    ]);

  // The listing is still worth showing without its reports.
  if (verificationError) reportError(new Error(verificationError.message));

  const verificationRows = (verifications ?? []) as Verification[];
  const enriched = enrichStation(station as Station, verificationRows);

  return {
    station: { ...enriched, notes: usefulNote(enriched.notes) },
    verifications: verificationRows,
    photos: (photos ?? []) as StationPhoto[],
  };
}
