import { describe, expect, it } from "vitest";
import { getAllPureGasStations } from "@/lib/data/pure-gas";
import { filterStations, type MapFilterOptions } from "@/lib/map/filter-stations";

const all = getAllPureGasStations();
const base: MapFilterOptions = {
  filters: { q: "", city: "", state: "", classification: "", minOctane: 0 },
  place: null,
  userLocation: null,
  nearbyOnly: false,
  hideInactive: true,
};

describe("filterStations", () => {
  it("shows stations near a picked place, not text matches for its label", () => {
    const label = "Austin, Texas, United States";
    const results = filterStations(all, {
      ...base,
      filters: { ...base.filters, q: label },
      place: { lat: 30.2672, lng: -97.7431, label },
    });
    expect(results.length).toBeGreaterThan(0);
    expect(results[0].distance_miles!).toBeLessThan(50);
    expect(results.at(-1)!.distance_miles!).toBeLessThanOrEqual(50);
  });

  it("matches a state by name or code", () => {
    const by = (state: string) =>
      filterStations(all, { ...base, filters: { ...base.filters, state } }).length;
    expect(by("texas")).toBeGreaterThan(0);
    expect(by("texas")).toBe(by("TX"));
  });

  it("hides stations reported closed unless asked", () => {
    const closed = [{ ...all[0], listing_status: "closed" as const }];
    expect(filterStations(closed, base)).toHaveLength(0);
    expect(filterStations(closed, { ...base, hideInactive: false })).toHaveLength(1);
  });

  it("keeps stations with the octane asked for", () => {
    const results = filterStations(all, {
      ...base,
      filters: { ...base.filters, minOctane: 93 },
    });
    expect(results.length).toBeGreaterThan(500);
    expect(results.length).toBeLessThan(all.length / 5);
  });

  it("limits to the user's area when nearby is on", () => {
    const results = filterStations(all, {
      ...base,
      userLocation: { lat: 36.16, lng: -86.78 },
      nearbyOnly: true,
    });
    expect(results.length).toBeGreaterThan(0);
    expect(results.length).toBeLessThan(all.length / 10);
  });
});
