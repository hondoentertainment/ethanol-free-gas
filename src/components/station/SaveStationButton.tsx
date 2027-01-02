"use client";

import { useState } from "react";
import { useSavedStations } from "@/hooks/useSavedStations";
import {
  savedStationMatcher,
  toggleSavedStation,
  type SavedStation,
} from "@/lib/offline/saved-stations";

export function SaveStationButton({ station }: { station: SavedStation }) {
  const saved = savedStationMatcher(useSavedStations())(station);
  const [failed, setFailed] = useState(false);

  return (
    <>
      <button
        type="button"
        aria-pressed={saved}
        onClick={() => setFailed(!toggleSavedStation(station))}
        className={`rounded-xl border px-3 py-1.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 ${
          saved
            ? "border-amber-300 bg-amber-50 text-amber-900"
            : "border-zinc-200 text-zinc-700 hover:bg-zinc-50"
        }`}
      >
        <span aria-hidden="true">{saved ? "★" : "☆"}</span>{" "}
        {saved ? "Saved" : "Save station"}
      </button>
      {failed && (
        <span className="text-xs text-amber-800" role="status">
          This browser isn&apos;t letting the app store anything.
        </span>
      )}
    </>
  );
}
