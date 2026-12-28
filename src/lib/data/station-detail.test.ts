import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

import { resolveStationId } from "@/lib/data/station-detail";

const UUID = "11111111-2222-4333-8444-555555555555";

function client(row: { id: string } | null) {
  const match = vi.fn(() => ({
    maybeSingle: async () => ({ data: row, error: null }),
  }));
  const supabase = { from: () => ({ select: () => ({ match }) }) };
  return {
    match,
    supabase: supabase as unknown as Parameters<typeof resolveStationId>[0],
  };
}

describe("resolveStationId", () => {
  it("finds the database row behind a bundled id", async () => {
    const { supabase, match } = client({ id: UUID });
    expect((await resolveStationId(supabase, "pg-123")).id).toBe(UUID);
    expect(match).toHaveBeenCalledWith({
      source: "pure-gas.org",
      external_id: "123",
    });
  });

  it("does not query for a database id or an unknown one", async () => {
    const { supabase, match } = client(null);
    expect((await resolveStationId(supabase, UUID)).id).toBe(UUID);
    expect((await resolveStationId(supabase, "mock-1")).id).toBeNull();
    expect(match).not.toHaveBeenCalled();
  });
});
