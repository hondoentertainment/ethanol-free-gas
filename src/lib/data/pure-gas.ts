import { readFileSync, existsSync } from "fs";
import { join } from "path";
import type { StationWithMeta } from "@/lib/types/station";
import { getVerificationLabel } from "@/lib/utils/verification";

export interface PureGasDataset {
  imported_at: string;
  source: string;
  attribution: string;
  count: number;
  stations: PureGasStationRow[];
}

export interface PureGasStationRow {
  pure_gas_id: string;
  name: string;
  address: string;
  city: string;
  state: string;
  zip: string | null;
  country: string;
  lat: number;
  lng: number;
  classification: "car" | "boat" | "dual";
  fuel_type: string;
  ethanol_percent: number;
  phone: string | null;
  hours: null;
  is_premium: boolean;
  is_sponsored: boolean;
  source: string;
  source_url: string;
  notes: string | null;
}

let cachedDataset: PureGasDataset | null = null;

function dataFilePath(): string {
  return join(process.cwd(), "data", "pure-gas-stations.json");
}

export function isPureGasDataAvailable(): boolean {
  return existsSync(dataFilePath());
}

export function loadPureGasDataset(): PureGasDataset | null {
  if (cachedDataset) return cachedDataset;
  const path = dataFilePath();
  if (!existsSync(path)) return null;

  try {
    const raw = readFileSync(path, "utf-8");
    cachedDataset = JSON.parse(raw) as PureGasDataset;
    return cachedDataset;
  } catch {
    return null;
  }
}

/** Prefix for bundled station ids, so they never collide with database UUIDs. */
export const PURE_GAS_ID_PREFIX = "pg-";

let cachedStations: StationWithMeta[] | null = null;
let notesById: Map<string, string | null> | null = null;

/** Drops placeholder text left in the source list. */
export function usefulNote(note: string | null | undefined): string | null {
  const text = note?.trim();
  return !text || /^comments?$|^bulk imported/i.test(text) ? null : text;
}

let stationsById: Map<string, StationWithMeta> | null = null;

export function getAllPureGasStations(): StationWithMeta[] {
  if (cachedStations) return cachedStations;
  const dataset = loadPureGasDataset();
  if (!dataset) return [];

  cachedStations = dataset.stations.map((row) => ({
    id: `${PURE_GAS_ID_PREFIX}${row.pure_gas_id}`,
    name: row.name,
    address: row.address,
    city: row.city,
    state: row.state,
    zip: row.zip,
    country: row.country,
    lat: row.lat,
    lng: row.lng,
    classification: row.classification,
    fuel_type: row.fuel_type,
    ethanol_percent: row.ethanol_percent,
    phone: row.phone,
    hours: null,
    is_premium: row.is_premium,
    is_sponsored: row.is_sponsored,
    submitted_by: null,
    created_at: dataset.imported_at,
    updated_at: dataset.imported_at,
    last_verification: null,
    latest_report: null,
    listing_status: "unknown",
    verification_label: getVerificationLabel(null),
  }));
  return cachedStations;
}

export function findPureGasStation(id: string): StationWithMeta | null {
  stationsById ??= new Map(getAllPureGasStations().map((s) => [s.id, s]));
  const station = stationsById.get(id);
  if (!station) return null;
  notesById ??= new Map(
    loadPureGasDataset()?.stations.map((row) => [
      `${PURE_GAS_ID_PREFIX}${row.pure_gas_id}`,
      usefulNote(row.notes),
    ])
  );
  return { ...station, notes: notesById.get(id) ?? null };
}

export function getPureGasImportedAt(): string | null {
  return loadPureGasDataset()?.imported_at ?? null;
}
