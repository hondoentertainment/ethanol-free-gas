import { afterEach, describe, expect, it, vi } from "vitest";
import { searchLocalPlaces } from "@/lib/geocode/local";
import { geocodeWithNominatim } from "@/lib/geocode/providers";

afterEach(() => vi.unstubAllGlobals());

describe("geocodeWithNominatim", () => {
  it("reads longitude from Nominatim's `lon` field", async () => {
    vi.stubGlobal("fetch", async () =>
      Response.json([
        { place_id: 1, display_name: "Austin", lat: "30.27", lon: "-97.74" },
      ])
    );
    const [place] = await geocodeWithNominatim("austin");
    expect(place).toMatchObject({ lat: 30.27, lng: -97.74 });
  });
});

describe("searchLocalPlaces", () => {
  it.each(["Nashville, TN", "nashville tn", "Nashville, Tennessee"])(
    "finds %s",
    (query) => {
      expect(searchLocalPlaces(query)[0]).toMatchObject({
        city: "Nashville",
        state: "TN",
      });
    }
  );
  it("returns nothing for unknown text", () => {
    expect(searchLocalPlaces("zzzzqq")).toEqual([]);
  });
});
