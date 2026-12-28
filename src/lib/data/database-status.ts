import { isSupabaseConfigured } from "@/lib/supabase/config";

/** How long to serve bundled data after a failure before trying again. */
const RETRY_AFTER_MS = 60_000;

let downUntil = 0;

/**
 * False when the database is not configured or failed in the last minute.
 * Without this pause every page view would wait for its own timeout.
 */
export function shouldTryDatabase(): boolean {
  return isSupabaseConfigured() && Date.now() >= downUntil;
}

export function markDatabaseDown(): void {
  downUntil = Date.now() + RETRY_AFTER_MS;
}
