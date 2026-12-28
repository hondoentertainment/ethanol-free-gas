"use client";

import { useEffect } from "react";

export function ServiceWorkerRegistration() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;

    let timer: number | undefined;
    navigator.serviceWorker
      .register("/sw.js")
      .then(() => navigator.serviceWorker.ready)
      .then((registration) => {
        // Give the map chunk time to load so it is saved for offline use too.
        timer = window.setTimeout(() => {
          const urls = performance
            .getEntriesByType("resource")
            .map((entry) => entry.name)
            .filter((name) => name.includes("/_next/static/"));
          registration.active?.postMessage({ type: "cache-assets", urls });
        }, 3000);
      })
      .catch(() => {
        // private mode or unsupported
      });
    return () => window.clearTimeout(timer);
  }, []);

  return null;
}
