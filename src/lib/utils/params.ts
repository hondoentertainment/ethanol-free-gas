/** Parses a coordinate; null for missing, non-numeric, or out-of-range input. */
export function parseCoordinate(
  value: unknown,
  kind: "lat" | "lng"
): number | null {
  if (typeof value === "string" ? value.trim() === "" : typeof value !== "number") {
    return null;
  }
  const number = Number(value);
  const limit = kind === "lat" ? 90 : 180;
  return Number.isFinite(number) && Math.abs(number) <= limit ? number : null;
}

/** Clamps a numeric query param, using the fallback when missing or invalid. */
export function clampedNumber(
  value: string | null,
  fallback: number,
  min: number,
  max: number
): number {
  const number = value == null || value.trim() === "" ? NaN : Number(value);
  return Math.min(Math.max(Number.isFinite(number) ? number : fallback, min), max);
}

/** Request body as an object, or null when it is not a valid JSON object. */
export async function readJsonBody(
  request: Request
): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await request.json();
    return body && typeof body === "object" && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/**
 * Restricts a post-login redirect to a path on this site. Without this,
 * `?next=@evil.example` turns `https://site` + next into another host.
 */
export function safeNextPath(next: string | null): string {
  if (!next || !next.startsWith("/")) return "/";
  try {
    const base = "https://internal.invalid";
    const url = new URL(next, base);
    return url.origin === base ? `${url.pathname}${url.search}${url.hash}` : "/";
  } catch {
    return "/";
  }
}
