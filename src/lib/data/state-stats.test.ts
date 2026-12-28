import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ tableDown: false, signals: 0 }));

vi.mock("@/lib/supabase/server", () => {
  const request = (result: () => unknown) => {
    const builder = {
      select: () => builder,
      order: () => builder,
      range: () => builder,
      retry: () => builder,
      abortSignal: () => {
        db.signals += 1;
        return builder;
      },
      then: (resolve: (value: unknown) => void) => resolve(result()),
    };
    return builder;
  };
  const failure = { data: null, error: { message: "failed" } };
  return {
    createClient: async () => ({
      rpc: () => request(() => failure),
      from: () =>
        request(() =>
          db.tableDown
            ? failure
            : { data: [{ state: "TX", country: "US" }], error: null }
        ),
    }),
  };
});

import { getStateStationStats } from "@/lib/data/state-stats";

beforeEach(() => {
  db.tableDown = false;
  db.signals = 0;
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://db.test");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "key");
});
afterEach(() => vi.unstubAllEnvs());

describe("getStateStationStats", () => {
  it("counts live rows when the counting function fails", async () => {
    expect(await getStateStationStats()).toEqual([
      { state: "TX", country: "US", count: 1 },
    ]);
    expect(db.signals).toBe(2); // both requests can time out
  });

  it("uses the bundled list when the table fails too", async () => {
    db.tableDown = true;
    expect((await getStateStationStats()).length).toBeGreaterThan(40);
  });
});
