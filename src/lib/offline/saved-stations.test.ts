import { beforeEach, expect, it, vi } from "vitest";
import {
  getSavedStations,
  savedStationMatcher,
  toggleSavedStation,
} from "@/lib/offline/saved-stations";

const station = { id: "pg-1", name: "Marina", lat: 30.12345, lng: -90.5 };
let store: Record<string, string>;

beforeEach(() => {
  store = {};
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store[key] ?? null,
    setItem: (key: string, value: string) => {
      store[key] = value;
    },
  });
});

it("saves and removes a station", () => {
  toggleSavedStation(station);
  expect(getSavedStations()).toEqual([station]);
  toggleSavedStation(station);
  expect(getSavedStations()).toEqual([]);
});

it("recognizes the same station under its database id", () => {
  toggleSavedStation(station);
  const live = { ...station, id: "0b1c-uuid" };
  expect(savedStationMatcher(getSavedStations())(live)).toBe(true);
  toggleSavedStation(live);
  expect(getSavedStations()).toEqual([]);
});

it("survives damaged or blocked storage", () => {
  store["e0-saved-stations"] = "{oops";
  expect(getSavedStations()).toEqual([]);
  vi.stubGlobal("localStorage", {
    getItem: () => null,
    setItem: () => {
      throw new Error("blocked");
    },
  });
  expect(toggleSavedStation(station)).toBe(false);
});
