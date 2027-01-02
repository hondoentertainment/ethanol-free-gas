"use client";

import { useSyncExternalStore } from "react";
import {
  getSavedStations,
  subscribeSavedStations,
  type SavedStation,
} from "@/lib/offline/saved-stations";

const NONE: SavedStation[] = [];

export function useSavedStations(): SavedStation[] {
  return useSyncExternalStore(
    subscribeSavedStations,
    getSavedStations,
    () => NONE
  );
}
