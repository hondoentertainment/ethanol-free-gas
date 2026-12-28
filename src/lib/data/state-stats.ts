import { unstable_rethrow } from "next/navigation";
import { getAllPureGasStations, getPureGasImportedAt } from "@/lib/data/pure-gas";
import { markDatabaseDown, shouldTryDatabase } from "@/lib/data/database-status";
import { createClient } from "@/lib/supabase/server";

export interface StateStat {
  state: string;
  country: string;
  count: number;
}

export interface CityStat {
  city: string;
  state: string;
  country: string;
  count: number;
}

type RegionRow = { city: string; state: string; country: string };

function countCities(rows: RegionRow[]): CityStat[] {
  const counts = new Map<string, CityStat>();
  for (const { city, state, country } of rows) {
    if (!city || !state) continue;
    const key = `${country}:${state}:${city.toLowerCase()}`;
    const existing = counts.get(key);
    if (existing) existing.count += 1;
    else counts.set(key, { city, state, country, count: 1 });
  }
  return Array.from(counts.values()).sort((a, b) => b.count - a.count);
}

function countStates(rows: Omit<RegionRow, "city">[]): StateStat[] {
  const counts = new Map<string, StateStat>();
  for (const { state, country } of rows) {
    const key = `${country}:${state}`;
    const existing = counts.get(key);
    if (existing) existing.count += 1;
    else counts.set(key, { state, country, count: 1 });
  }
  return Array.from(counts.values()).sort((a, b) => b.count - a.count);
}

/** A database that hangs should give way to the bundled list. */
const QUERY_TIMEOUT_MS = 8000;

/** Every row of a stations select, or null when the database is unavailable. */
async function fetchAllRows<T>(
  columns: string,
  deadline?: AbortSignal
): Promise<T[] | null> {
  if (!shouldTryDatabase()) return null;
  const PAGE_SIZE = 1000;
  const rows: T[] = [];
  try {
    const supabase = await createClient();
    for (let from = 0; ; from += PAGE_SIZE) {
      const { data, error } = await supabase
        .from("stations")
        .select(columns)
        .order("id", { ascending: true })
        .range(from, from + PAGE_SIZE - 1)
        .retry(false)
        .abortSignal(deadline ?? AbortSignal.timeout(QUERY_TIMEOUT_MS));
      if (error || !data) {
        markDatabaseDown();
        return null;
      }
      rows.push(...(data as T[]));
      if (data.length < PAGE_SIZE) return rows;
    }
  } catch (error) {
    unstable_rethrow(error);
    return null;
  }
}

/** Station counts per city, for city landing pages and the sitemap. */
export async function getCityStationStats(): Promise<CityStat[]> {
  const rows = await fetchAllRows<RegionRow>("city, state, country");
  return countCities(rows ?? getAllPureGasStations());
}

export interface StationSitemapEntry {
  id: string;
  updated_at: string | null;
}

/** Minimal station rows (id + updated_at) for the sitemap. */
export async function getStationSitemapEntries(): Promise<StationSitemapEntry[]> {
  const rows = await fetchAllRows<StationSitemapEntry>("id, updated_at");
  if (rows) return rows;
  const importedAt = getPureGasImportedAt();
  return getAllPureGasStations().map(({ id }) => ({ id, updated_at: importedAt }));
}

export async function getStateStationStats(): Promise<StateStat[]> {
  // Shared, so a hung database is only waited for once.
  const deadline = AbortSignal.timeout(QUERY_TIMEOUT_MS);
  if (shouldTryDatabase()) {
    try {
      const supabase = await createClient();
      const { data, error } = await supabase
        .rpc("state_station_counts")
        .retry(false)
        .abortSignal(deadline);
      if (!error && data) return data as StateStat[];
    } catch (error) {
      // Fall through to counting the rows.
      unstable_rethrow(error);
    }
  }
  const rows = await fetchAllRows<Omit<RegionRow, "city">>(
    "state, country",
    deadline
  );
  return countStates(rows ?? getAllPureGasStations());
}

export {
  CA_PROVINCE_NAMES,
  getRegionName,
  US_STATE_NAMES,
} from "@/lib/data/region-names";
