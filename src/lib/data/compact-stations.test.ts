import { describe, expect, it } from "vitest";
import { decodeStations, encodeStations } from "@/lib/data/compact-stations";
import { findPureGasStation, getAllPureGasStations } from "@/lib/data/pure-gas";

describe("compact station list", () => {
  const stations = getAllPureGasStations();

  it("stays under the 4.5 MB serverless response limit", () => {
    const bytes = Buffer.byteLength(JSON.stringify(encodeStations(stations)));
    expect(bytes).toBeLessThan(4 * 1024 * 1024);
  });

  it("round-trips listings, including community reports", () => {
    const reported = {
      ...stations[0],
      is_premium: true,
      listing_status: "closed" as const,
      latest_report: { status: "closed" as const, created_at: "2026-01-01" },
    };
    const [a, b] = decodeStations(
      JSON.parse(JSON.stringify(encodeStations([reported, stations[1]])))
    );
    expect(a).toMatchObject({
      id: reported.id,
      is_premium: true,
      listing_status: "closed",
    });
    expect(b).toMatchObject({
      id: stations[1].id,
      lat: stations[1].lat,
      listing_status: "unknown",
      verification_label: "unverified",
    });
  });

  it("rejects data it does not understand", () => {
    expect(() => decodeStations({ version: 2 } as never)).toThrow();
  });

  it("finds a bundled station by id", () => {
    expect(findPureGasStation(stations[5].id)?.name).toBe(stations[5].name);
    expect(findPureGasStation("pg-nope")).toBeNull();
  });
});
