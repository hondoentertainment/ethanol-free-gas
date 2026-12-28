import { describe, expect, it } from "vitest";
import {
  createRouteLocator,
  distanceToPolylineMiles,
  sortStationsForDisplay,
} from "@/lib/utils/route";

describe("distanceToPolylineMiles", () => {
  it("returns 0 for a point on the polyline", () => {
    const polyline = [
      { lat: 38.0, lng: -76.0 },
      { lat: 39.0, lng: -76.0 },
    ];
    const distance = distanceToPolylineMiles({ lat: 38.5, lng: -76.0 }, polyline);
    expect(distance).toBeLessThan(0.01);
  });
});

describe("sortStationsForDisplay", () => {
  it("sorts premium stations first", () => {
    const sorted = sortStationsForDisplay([
      { is_premium: false, distance_miles: 1 },
      { is_premium: true, distance_miles: 10 },
    ]);
    expect(sorted[0].is_premium).toBe(true);
  });
});

describe("createRouteLocator", () => {
  // A long, detailed route: about 690 miles of north-south road, 5000 points.
  const route = Array.from({ length: 5000 }, (_, i) => ({
    lat: 30 + i * 0.002,
    lng: -97 + Math.sin(i / 50) * 0.05,
  }));

  it("agrees with a check of every segment", () => {
    const locate = createRouteLocator(route, 5);
    for (let i = 0; i < 60; i++) {
      const point = { lat: 30 + i * 0.16, lng: -97.1 + (i % 7) * 0.04 };
      const exact = distanceToPolylineMiles(point, route);
      const found = locate(point);
      if (exact <= 5) expect(found!.distance).toBeCloseTo(exact, 6);
      else expect(found).toBeNull();
    }
  });

  it("measures how far along the route a station is", () => {
    const locate = createRouteLocator(
      [
        { lat: 30, lng: -97 },
        { lat: 32, lng: -97 },
      ],
      5
    );
    expect(locate({ lat: 31, lng: -97.01 })!.mile).toBeCloseTo(69.1, 0);
    expect(locate({ lat: 31, lng: -98 })).toBeNull();
  });
});
