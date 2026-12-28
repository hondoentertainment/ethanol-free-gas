import { LEGEND_ITEMS } from "@/lib/map/colors";

const BOX =
  "rounded-xl border border-zinc-200/80 bg-white/95 px-3 py-2 text-xs shadow-md backdrop-blur-sm";

function LegendItems() {
  return (
    <ul className="mt-1.5 space-y-1 text-zinc-600">
      {LEGEND_ITEMS.map((item) => (
        <li key={item.label} className="flex items-center gap-2">
          <span
            className="h-3 w-3 rounded-full ring-2 ring-white"
            style={{ backgroundColor: item.color }}
            aria-hidden="true"
          />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

/** Folded on phones, where the open legend would run under the map buttons. */
export function MapLegend() {
  return (
    <>
      <details className={`${BOX} sm:hidden`}>
        <summary className="cursor-pointer py-1 font-semibold text-zinc-800">
          Legend
        </summary>
        <LegendItems />
      </details>
      <div className={`${BOX} hidden sm:block`} role="group" aria-label="Map legend">
        <p className="font-semibold text-zinc-800">Station type</p>
        <LegendItems />
      </div>
    </>
  );
}
