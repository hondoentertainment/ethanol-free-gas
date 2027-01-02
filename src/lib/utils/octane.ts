/** Octane ratings in a fuel label such as "E0 Gasoline (87, 91)". */
export function getOctanes(fuelType: string): number[] {
  const listed = fuelType.match(/\(([^)]*)\)/)?.[1] ?? "";
  return (listed.match(/\d+/g) ?? [])
    .map(Number)
    .filter((octane) => octane >= 80 && octane <= 120);
}

/** True when a station lists this octane or higher. Unlisted octane is a no. */
export function hasOctane(fuelType: string, minimum: number): boolean {
  return getOctanes(fuelType).some((octane) => octane >= minimum);
}
