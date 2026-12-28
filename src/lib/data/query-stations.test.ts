import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Station } from "@/lib/types/station";

/** Minimal PostgREST stand-in: applies filters and the 1000-row response cap. */
const db = vi.hoisted(() => ({
  stations: [] as Record<string, unknown>[],
  verifications: [] as Record<string, unknown>[],
  error: null as { message: string } | null,
  verificationError: null as { message: string } | null,
  orFilters: [] as string[],
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from(table: "stations" | "verifications") {
      let rows = [...db[table]];
      const error =
        db.error ?? (table === "verifications" ? db.verificationError : null);
      let range = [0, Infinity];
      const compare =
        (test: (a: never, b: never) => boolean) => (column: string, value: unknown) => {
          rows = rows.filter((row) => test(row[column] as never, value as never));
          return builder;
        };
      const builder = {
        select: () => builder,
        order: () => builder,
        retry: () => builder,
        abortSignal: () => builder,
        eq: compare((a, b) => a === b),
        ilike: compare((a: string, b: string) => a.toLowerCase() === b.toLowerCase()),
        gte: compare((a, b) => a >= b),
        lte: compare((a, b) => a <= b),
        in: compare((a, b: never[]) => b.includes(a)),
        or: (filter: string) => {
          db.orFilters.push(filter);
          return builder;
        },
        range: (from: number, to: number) => {
          range = [from, to];
          return builder;
        },
        then: (resolve: (value: unknown) => void) =>
          resolve({
            data: error
              ? null
              : rows.slice(range[0], Math.min(range[1] + 1, range[0] + 1000)),
            count: rows.length,
            error,
          }),
      };
      return builder;
    },
  }),
}));

import {
  queryStations,
  queryStationsWithSource,
  sanitizeSearchText,
} from "@/lib/data/query-stations";

const station = (id: string, lat: number, lng: number): Station => ({
  id,
  name: `Station ${id}`,
  address: "1 Main St",
  city: "Testville",
  state: "TX",
  zip: null,
  country: "US",
  lat,
  lng,
  classification: "car",
  fuel_type: "E0",
  ethanol_percent: 0,
  phone: null,
  hours: null,
  is_premium: false,
  is_sponsored: false,
  submitted_by: null,
  created_at: "",
  updated_at: "",
});

const insert = (...rows: Station[]) =>
  db.stations.push(...(rows as unknown as Record<string, unknown>[]));

beforeEach(() => {
  db.stations = [];
  db.verifications = [];
  db.error = null;
  db.verificationError = null;
  db.orFilters = [];
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://db.test");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "key");
});
afterEach(() => vi.unstubAllEnvs());

describe("queryStations with a database", () => {
  it("returns the nearest stations even when many rows precede them", async () => {
    for (let i = 0; i < 1500; i++) insert(station(`far-${i}`, 30.3, -97));
    insert(station("near", 30.001, -97));
    const results = await queryStations({ lat: 30, lng: -97, radius: 50, limit: 5 });
    expect(results).toHaveLength(5);
    expect(results[0].id).toBe("near");
  });

  it("keeps on-route stations when the bounding box is full of others", async () => {
    for (let i = 0; i < 300; i++) insert(station(`off-${i}`, 34.5, -99.5));
    insert(station("second", 33, -97), station("first", 31, -97));
    const results = await queryStations({
      routePolyline: [
        { lat: 30, lng: -97 },
        { lat: 35, lng: -97 },
        { lat: 35, lng: -100 },
      ],
      corridorMiles: 5,
      limit: 100,
    });
    expect(results.map((s) => s.id)).toEqual(["first", "second"]);
  });

  it("reads verifications past the 1000-row response cap", async () => {
    for (let i = 0; i < 400; i++) insert(station(`s-${i}`, 30, -97));
    for (let i = 0; i < 1200; i++) {
      db.verifications.push({
        station_id: i === 1199 ? "s-399" : "s-0",
        status: "closed",
        created_at: "2026-01-01T00:00:00Z",
      });
    }
    const results = await queryStations({ all: true });
    expect(results.find((s) => s.id === "s-399")?.listing_status).toBe("closed");
  });

  it("keeps live stations when only the verifications fail", async () => {
    insert(station("live", 30, -97));
    db.verificationError = { message: "statement timeout" };
    for (let i = 0; i < 2; i++) {
      const { stations, source, complete } = await queryStationsWithSource({
        all: true,
      });
      expect(source).toBe("supabase");
      expect(complete).toBe(false); // keeps it out of the long-lived cache
      expect(stations.map((s) => s.id)).toEqual(["live"]);
    }
  });

  it("accepts a full state name", async () => {
    insert(station("tx", 30, -97));
    expect(await queryStations({ state: "Texas", all: true })).toHaveLength(1);
  });

  it("strips filter syntax from search text", async () => {
    await queryStations({ q: "joe's, (id.eq.1)" });
    expect(db.orFilters[0]).not.toMatch(/[()]/);
    expect(db.orFilters[0].split(",")).toHaveLength(4);
    expect(sanitizeSearchText('a,b(c)%*"\\')).toBe("a b c");
  });
});

describe("queryStations without a working database", () => {
  it("falls back to the bundled list when the database is down", async () => {
    db.error = { message: "fetch failed" };
    const { stations, source } = await queryStationsWithSource({ all: true });
    expect(source).toBe("pure-gas");
    expect(stations.length).toBeGreaterThan(10000);
    expect(new Set(stations.map((s) => s.id)).size).toBe(stations.length);
  });

  it("tries the database again a minute after a failure", async () => {
    // Start past the pause left by the test above.
    vi.useFakeTimers({ now: Date.now() + 120_000 });
    try {
      db.error = { message: "fetch failed" };
      expect((await queryStationsWithSource({})).source).toBe("pure-gas");
      db.error = null;
      insert(station("live", 30, -97));
      expect((await queryStationsWithSource({})).source).toBe("pure-gas");
      vi.advanceTimersByTime(61_000);
      expect((await queryStationsWithSource({})).source).toBe("supabase");
    } finally {
      vi.useRealTimers();
    }
  });

  it("finds nearby bundled stations, closest first", async () => {
    vi.unstubAllEnvs();
    const results = await queryStations({ lat: 36.16, lng: -86.78, radius: 25 });
    const distances = results.map((s) => s.distance_miles!);
    expect(distances.length).toBeGreaterThan(3);
    expect(distances).toEqual([...distances].sort((a, b) => a - b));
  });
});
