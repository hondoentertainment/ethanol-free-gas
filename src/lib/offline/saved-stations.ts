/**
 * Stations saved on this device, so saving needs no account or connection.
 * A station's id changes when the app switches between its database and bundled
 * list, so a name and position are kept too.
 */
export interface SavedStation {
  id: string;
  name: string;
  lat: number;
  lng: number;
}

const STORAGE_KEY = "e0-saved-stations";
const NONE: SavedStation[] = [];
const listeners = new Set<() => void>();

let lastRaw: string | null = null;
let lastParsed = NONE;

/** Returns the same array until the saved list changes. */
export function getSavedStations(): SavedStation[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    return NONE;
  }
  if (raw === lastRaw) return lastParsed;
  lastRaw = raw;
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : NONE;
    lastParsed = Array.isArray(parsed) ? parsed : NONE;
  } catch {
    lastParsed = NONE;
  }
  return lastParsed;
}

const placeKey = ({ name, lat, lng }: Omit<SavedStation, "id">) =>
  `${name}|${lat.toFixed(4)}|${lng.toFixed(4)}`;

/** A fast check for whether a station is in the saved list. */
export function savedStationMatcher(saved: SavedStation[]) {
  const keys = new Set(saved.flatMap((s) => [s.id, placeKey(s)]));
  return (station: SavedStation) =>
    keys.has(station.id) || keys.has(placeKey(station));
}

/** Saves or removes a station. False when the device refuses to store it. */
export function toggleSavedStation(station: SavedStation): boolean {
  const { id, name, lat, lng } = station;
  const saved = getSavedStations();
  const next = savedStationMatcher(saved)(station)
    ? saved.filter((s) => !savedStationMatcher([s])(station))
    : [{ id, name, lat, lng }, ...saved];
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    return false;
  }
  listeners.forEach((listener) => listener());
  return true;
}

export function subscribeSavedStations(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}
