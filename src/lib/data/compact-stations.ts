import type { StationWithMeta } from "@/lib/types/station";
import { getVerificationLabel } from "@/lib/utils/verification";

/**
 * Column-ordered encoding of the nationwide list. The plain JSON is about 9 MB,
 * over the 4.5 MB response limit of serverless hosts and the ~5 MB localStorage
 * quota; rows without repeated keys come to roughly a quarter of that.
 */
const FIELDS = [
  "id",
  "name",
  "address",
  "city",
  "state",
  "zip",
  "country",
  "lat",
  "lng",
  "classification",
  "fuel_type",
  "ethanol_percent",
  "phone",
] as const;

type Row = unknown[];

export interface CompactStations {
  version: 1;
  rows: Row[];
}

/** Only sent for the few stations that differ from a plain unverified listing. */
type Extra = Pick<
  StationWithMeta,
  | "is_premium"
  | "is_sponsored"
  | "last_verification"
  | "latest_report"
  | "listing_status"
  | "verification_stale"
>;

export function encodeStations(stations: StationWithMeta[]): CompactStations {
  return {
    version: 1,
    rows: stations.map((station) => {
      const row: Row = FIELDS.map((field) => station[field]);
      if (station.is_premium || station.is_sponsored || station.latest_report) {
        const extra: Extra = {
          is_premium: station.is_premium,
          is_sponsored: station.is_sponsored,
          last_verification: station.last_verification,
          latest_report: station.latest_report,
          listing_status: station.listing_status,
          verification_stale: station.verification_stale,
        };
        row.push(extra);
      }
      return row;
    }),
  };
}

export function decodeStations(data: CompactStations): StationWithMeta[] {
  if (data?.version !== 1 || !Array.isArray(data.rows)) {
    throw new Error("Unrecognized station data");
  }
  return data.rows.map((row) => {
    const base = Object.fromEntries(
      FIELDS.map((field, index) => [field, row[index]])
    ) as Pick<StationWithMeta, (typeof FIELDS)[number]>;
    const extra = row[FIELDS.length] as Extra | undefined;
    return {
      ...base,
      hours: null,
      is_premium: false,
      is_sponsored: false,
      submitted_by: null,
      created_at: "",
      updated_at: "",
      last_verification: null,
      latest_report: null,
      listing_status: "unknown",
      ...extra,
      verification_label: getVerificationLabel(extra?.last_verification ?? null),
    };
  });
}
