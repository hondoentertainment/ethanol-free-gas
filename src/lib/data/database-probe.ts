import { markDatabaseDown, shouldTryDatabase } from "@/lib/data/database-status";
import { createClient } from "@/lib/supabase/server";

const PROBE_TIMEOUT_MS = 4000;

/** Asks the database for one row, unless it failed in the last minute. */
export async function isDatabaseReachable(): Promise<boolean> {
  if (!shouldTryDatabase()) return false;
  const supabase = await createClient();
  const { error } = await supabase
    .from("stations")
    .select("id")
    .limit(1)
    .retry(false)
    .abortSignal(AbortSignal.timeout(PROBE_TIMEOUT_MS));
  if (error) markDatabaseDown();
  return !error;
}
