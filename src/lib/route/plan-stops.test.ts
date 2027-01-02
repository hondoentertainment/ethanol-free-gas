import { describe, expect, it } from "vitest";
import {
  googleMapsTripUrl,
  planFuelStops,
  routeMiles,
} from "@/lib/route/plan-stops";
import type { ListingStatus, StationWithMeta } from "@/lib/types/station";

const at = (mile: number, detour = 0, listing_status: ListingStatus = "unknown") =>
  ({
    id: `m${mile}`,
    lat: 30,
    lng: -90,
    route_mile: mile,
    distance_from_route_miles: detour,
    listing_status,
  }) as StationWithMeta;

const miles = (stations: StationWithMeta[], total: number, range: number) =>
  planFuelStops(stations, total, range).stops.map((s) => s.mile);

describe("planFuelStops", () => {
  it("needs no stop when the trip fits in one tank", () => {
    expect(planFuelStops([at(50)], 150, 200)).toMatchObject({ stops: [], gaps: [] });
  });

  it("goes as far as it can between stops", () => {
    expect(miles([at(40), at(90), at(150), at(190), at(260)], 300, 100)).toEqual([
      90, 190, 260,
    ]);
  });

  it("prefers a short detour when stations are close together", () => {
    expect(miles([at(92, 0.2), at(95, 4)], 180, 100)).toEqual([92]);
  });

  it("counts detours against the range", () => {
    const { stops } = planFuelStops([at(90, 1), at(98, 5)], 180, 100);
    expect(stops[0]).toMatchObject({ mile: 90, legMiles: 91 });
  });

  it("reports a gap and carries on from the next station", () => {
    const plan = planFuelStops([at(80), at(250)], 330, 100);
    expect(plan.stops.map((s) => s.mile)).toEqual([80, 250]);
    expect(plan.gaps).toEqual([{ fromMile: 80, toMile: 250, miles: 170 }]);
  });

  it("reports a gap to the destination when stations run out", () => {
    const plan = planFuelStops([at(80)], 300, 100);
    expect(plan.gaps).toEqual([{ fromMile: 80, toMile: 300, miles: 220 }]);
    expect(planFuelStops([], 300, 100).gaps).toHaveLength(1);
  });

  it("skips stations reported closed or out of E0", () => {
    expect(miles([at(60), at(90, 0, "closed"), at(95, 0, "no_e0")], 150, 100)).toEqual([60]);
  });
});

describe("googleMapsTripUrl", () => {
  it("lists the stops in order, up to the nine that Google allows", () => {
    const { stops } = planFuelStops(
      Array.from({ length: 12 }, (_, i) => at((i + 1) * 90)),
      1170,
      100
    );
    expect(stops).toHaveLength(12);
    const url = new URL(
      googleMapsTripUrl({ lat: 1, lng: 2 }, { lat: 3, lng: 4 }, stops)
    );
    expect(url.searchParams.get("origin")).toBe("1,2");
    expect(url.searchParams.get("waypoints")!.split("|")).toHaveLength(9);
  });
});

it("measures a route", () => {
  expect(routeMiles([{ lat: 30, lng: -90 }, { lat: 31, lng: -90 }])).toBeCloseTo(69, 0);
});
