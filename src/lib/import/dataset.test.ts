import { expect, it } from "vitest";
import { checkImportSize, formatDataset } from "../../../scripts/lib/dataset.mjs";

it("writes one station per line, in id order", () => {
  const text: string = formatDataset({
    count: 2,
    stations: [{ pure_gas_id: "10" }, { pure_gas_id: "9" }],
  });
  expect(JSON.parse(text)).toEqual({
    count: 2,
    stations: [{ pure_gas_id: "9" }, { pure_gas_id: "10" }],
  });
  expect(text.trimEnd().split("\n")).toHaveLength(4);
});

it("refuses an import that lost many stations", () => {
  expect(() => checkImportSize(0, 0)).toThrow();
  expect(() => checkImportSize(800, 1000)).toThrow(/Keeping the current list/);
  expect(() => checkImportSize(950, 1000)).not.toThrow();
});
