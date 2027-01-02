import { markDatabaseDown, shouldTryDatabase } from "@/lib/data/database-status";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const REFRESH_TIMEOUT_MS = 3000;

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: {
          name: string;
          value: string;
          options: CookieOptions;
        }[]) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // Refreshing an expired session retries for up to 30 seconds when the
  // accounts service is down, and would hold up every page for that visitor.
  if (!shouldTryDatabase()) return supabaseResponse;
  const answered = await Promise.race([
    supabase.auth.getUser().then(
      () => true,
      () => true
    ),
    new Promise<boolean>((resolve) =>
      setTimeout(() => resolve(false), REFRESH_TIMEOUT_MS)
    ),
  ]);
  if (!answered) markDatabaseDown();

  return supabaseResponse;
}
