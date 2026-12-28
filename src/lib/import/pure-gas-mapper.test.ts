import { describe, expect, it } from "vitest";
import { mapPureGasRow } from "@/lib/import/pure-gas-mapper";
import { toSupabaseRow } from "../../../scripts/lib/pure-gas.mjs";

const raw = {
  id: 7,
  name: "Joe's",
  city: "Austin",
  state: { code: "TX" },
  location: { latitude: 30, longitude: -97 },
};

describe("station import", () => {
  // An upsert overwrites every column it is sent, so a paid listing would lose
  // its premium status each week if the import included it.
  it("never sends premium status or hours", () => {
    const rows = [mapPureGasRow(raw)!, toSupabaseRow({ ...raw, pure_gas_id: "7" })];
    for (const row of rows) {
      expect(row).toMatchObject({ external_id: "7", source: "pure-gas.org" });
      for (const column of ["is_premium", "is_sponsored", "hours"]) {
        expect(row).not.toHaveProperty(column);
      }
    }
  });

  it("skips removed stations and ones without coordinates", () => {
    expect(mapPureGasRow({ ...raw, removed: true })).toBeNull();
    expect(mapPureGasRow({ ...raw, location: undefined })).toBeNull();
  });
});
