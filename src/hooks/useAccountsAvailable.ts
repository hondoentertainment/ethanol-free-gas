"use client";

import { useEffect, useState } from "react";

let request: Promise<boolean> | null = null;

function fetchAvailability(): Promise<boolean> {
  request ??= fetch("/api/status")
    .then((response) => response.json())
    .then((data) => data.accounts !== false)
    // Being offline, or a failed check, is not proof that accounts are down.
    .catch(() => true)
    .finally(() => {
      // Shared by everything on the page, then asked again on the next one.
      window.setTimeout(() => (request = null), 30_000);
    });
  return request;
}

/** False once the server says sign-in and community features are down. */
export function useAccountsAvailable(): boolean {
  const [available, setAvailable] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void fetchAvailability().then((value) => {
      if (!cancelled) setAvailable(value);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return available;
}
