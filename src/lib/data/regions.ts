import { CA_PROVINCE_NAMES, US_STATE_NAMES } from "@/lib/data/region-names";

const CODE_BY_NAME = new Map(
  [...Object.entries(US_STATE_NAMES), ...Object.entries(CA_PROVINCE_NAMES)].map(
    ([code, name]) => [name.toLowerCase(), code]
  )
);
CODE_BY_NAME.set("newfoundland and labrador", "NF");
CODE_BY_NAME.set("québec", "QC");

/** "Texas", "texas" or "tx" → "TX". Unknown values are returned uppercased. */
export function toRegionCode(value: string): string {
  const trimmed = value.trim();
  return CODE_BY_NAME.get(trimmed.toLowerCase()) ?? trimmed.toUpperCase();
}
