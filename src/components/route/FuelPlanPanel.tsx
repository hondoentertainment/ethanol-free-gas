"use client";

import {
  googleMapsTripUrl,
  MAX_MAP_STOPS,
  type FuelPlan,
} from "@/lib/route/plan-stops";
import type { StationWithMeta } from "@/lib/types/station";
import type { RouteEndpoints } from "@/lib/utils/route-share";

export const MIN_RANGE = 30;
export const MAX_RANGE = 600;

const round = (miles: number) => Math.round(miles).toLocaleString();

export function FuelPlanPanel({
  plan,
  rangeMiles,
  onRangeChange,
  onlyStops,
  onOnlyStopsChange,
  endpoints,
  onSelectStation,
}: {
  plan: FuelPlan;
  rangeMiles: number;
  onRangeChange: (miles: number) => void;
  onlyStops: boolean;
  onOnlyStopsChange: (only: boolean) => void;
  endpoints: RouteEndpoints;
  onSelectStation: (station: StationWithMeta) => void;
}) {
  const { stops, gaps, totalMiles } = plan;

  return (
    <section
      aria-label="Fill-up plan"
      className="rounded-2xl border border-sky-200 bg-sky-50/80 p-4"
    >
      <h3 className="text-sm font-semibold text-sky-950">Fill-up plan</h3>
      <label className="mt-2 block text-sm text-zinc-700">
        Miles between fill-ups: <strong>{rangeMiles}</strong>
        <input
          type="range"
          min={MIN_RANGE}
          max={MAX_RANGE}
          step={10}
          value={rangeMiles}
          onChange={(e) => onRangeChange(Number(e.target.value))}
          className="mt-1 w-full"
        />
      </label>

      <p className="mt-2 text-sm text-zinc-800" role="status">
        {stops.length === 0 && gaps.length === 0
          ? `This ${round(totalMiles)} mile trip fits in one tank.`
          : `${stops.length} ${stops.length === 1 ? "stop" : "stops"} over ${round(
              totalMiles
            )} miles, leaving with a full tank.`}
      </p>

      {gaps.map((gap) => (
        <p
          key={gap.fromMile}
          className="mt-2 rounded-xl bg-amber-100 px-3 py-2 text-sm text-amber-950"
        >
          No listed station in range from mile {round(gap.fromMile)} to mile{" "}
          {round(gap.toMile)}. You would need to cover {round(gap.miles)} miles.
        </p>
      ))}

      {stops.length > 0 && (
        <>
          <ol className="mt-3 space-y-1">
            {stops.map(({ station, mile, legMiles }, index) => (
              <li key={station.id}>
                <button
                  type="button"
                  onClick={() => onSelectStation(station)}
                  className="flex w-full items-baseline gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-white focus-visible:outline-2 focus-visible:outline-sky-600"
                >
                  <span className="font-semibold text-sky-800">{index + 1}.</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-zinc-900">
                      {station.name}
                    </span>
                    <span className="block truncate text-zinc-600">
                      {station.city}, {station.state} · after {round(legMiles)} mi
                    </span>
                  </span>
                  <span className="shrink-0 text-zinc-500">Mile {round(mile)}</span>
                </button>
              </li>
            ))}
          </ol>
          <label className="mt-2 flex items-center gap-2 text-sm text-zinc-700">
            <input
              type="checkbox"
              checked={onlyStops}
              onChange={(e) => onOnlyStopsChange(e.target.checked)}
            />
            Show only these stops on the map
          </label>
          <a
            href={googleMapsTripUrl(endpoints.origin, endpoints.dest, stops)}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 inline-block rounded-xl bg-sky-600 px-3 py-2 text-sm font-medium text-white hover:bg-sky-700"
          >
            {stops.length > MAX_MAP_STOPS
              ? `Open with the first ${MAX_MAP_STOPS} stops in Google Maps`
              : "Open trip in Google Maps"}
          </a>
        </>
      )}
      <p className="mt-3 text-xs text-zinc-600">
        Listings can be out of date. Call ahead before you count on a stop.
      </p>
    </section>
  );
}
