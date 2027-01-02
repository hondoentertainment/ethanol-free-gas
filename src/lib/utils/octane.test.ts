import { expect, it } from "vitest";
import { getOctanes, hasOctane } from "@/lib/utils/octane";

it("reads the octanes a station lists", () => {
  expect(getOctanes("E0 Gasoline (87, 91)")).toEqual([87, 91]);
  expect(getOctanes("E0 Gasoline (E0)")).toEqual([]);
  expect(getOctanes("E0 Gasoline")).toEqual([]);
});

it("matches the highest octane, and never an unlisted one", () => {
  expect(hasOctane("E0 Gasoline (87, 91)", 91)).toBe(true);
  expect(hasOctane("E0 Gasoline (87, 89)", 91)).toBe(false);
  expect(hasOctane("E0 Gasoline", 87)).toBe(false);
});
