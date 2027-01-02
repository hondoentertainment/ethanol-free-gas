/** A source outage can answer with few or no stations. Don't publish that. */
const MIN_SHARE_OF_PREVIOUS = 0.9;

export function checkImportSize(count, previous) {
  if (count === 0 || count < previous * MIN_SHARE_OF_PREVIOUS) {
    throw new Error(
      `Got ${count} stations but the current list has ${previous}. Keeping the current list.`
    );
  }
}

/**
 * One station per line in a fixed order, so a weekly update changes only the
 * lines of stations that changed instead of rewriting an 8 MB line.
 */
export function formatDataset({ stations, ...meta }) {
  const rows = [...stations]
    .sort((a, b) => Number(a.pure_gas_id) - Number(b.pure_gas_id))
    .map((station) => JSON.stringify(station));
  const head = JSON.stringify(meta).slice(0, -1);
  return `${head},"stations":[\n${rows.join(",\n")}\n]}\n`;
}
