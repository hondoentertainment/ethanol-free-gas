import {
  decodeStations,
  encodeStations,
  type CompactStations,
} from "@/lib/data/compact-stations";
import type { StationWithMeta } from "@/lib/types/station";

/**
 * The nationwide list, kept in IndexedDB for instant and offline loads. It is
 * larger than the ~5 MB localStorage quota, where saving it fails silently.
 */
const DB_NAME = "e0-finder";
const STORE = "stations";
const KEY = "nationwide";
const LEGACY_STORAGE_KEY = "e0finder_stations_cache";

interface StoredStations {
  data: CompactStations;
  savedAt: number;
}

function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB_NAME, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const transaction = db.transaction(STORE, mode);
      const request = run(transaction.objectStore(STORE));
      transaction.oncomplete = () => {
        db.close();
        resolve(request.result);
      };
      transaction.onabort = () => {
        db.close();
        reject(transaction.error);
      };
    };
  });
}

/** Saves the list. Returns false when storage is unavailable or full. */
export async function cacheStations(stations: StationWithMeta[]): Promise<boolean> {
  try {
    localStorage.removeItem(LEGACY_STORAGE_KEY);
    const value: StoredStations = {
      data: encodeStations(stations),
      savedAt: Date.now(),
    };
    await withStore("readwrite", (store) => store.put(value, KEY));
    return true;
  } catch {
    return false;
  }
}

export async function getCachedStations(): Promise<{
  stations: StationWithMeta[];
  savedAt: number;
} | null> {
  try {
    const stored = await withStore<StoredStations | undefined>(
      "readonly",
      (store) => store.get(KEY)
    );
    return stored
      ? { stations: decodeStations(stored.data), savedAt: stored.savedAt }
      : null;
  } catch {
    return null;
  }
}

export async function hasCachedStations(): Promise<boolean> {
  try {
    return (await withStore("readonly", (store) => store.count(KEY))) > 0;
  } catch {
    return false;
  }
}
