import { isDatabaseReachable } from "@/lib/data/database-probe";
import { NextResponse } from "next/server";

/**
 * Whether sign-in, reports, ratings and alerts can work right now. Unlike
 * /api/health, which is for monitoring, this is quick and always answers 200.
 */
export async function GET() {
  return NextResponse.json(
    { accounts: await isDatabaseReachable() },
    { headers: { "Cache-Control": "public, max-age=30, s-maxage=30" } }
  );
}
