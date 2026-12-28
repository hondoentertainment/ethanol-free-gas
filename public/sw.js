const VERSION = "v3";
const PAGE_CACHE = `e0-pages-${VERSION}`;
const ASSET_CACHE = `e0-assets-${VERSION}`;
const APP_SHELL = ["/", "/manifest.webmanifest", "/icons/icon.svg"];
const MAX_PAGES = 60;
const MAX_ASSETS = 200;

// Signed-in or per-user pages are never stored on the device.
const PRIVATE_PATHS = /^\/(admin|auth|profile|alerts)(\/|$)/;

const OFFLINE_PAGE = `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width"><title>Offline · E0 Finder</title>
<body style="font-family:system-ui;max-width:28rem;margin:20vh auto;padding:0 1rem">
<h1>You're offline</h1><p>This page hasn't been saved on your device.</p>
<p><a href="/">Open the saved station map</a></p></body></html>`;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(PAGE_CACHE).then((cache) => cache.addAll(APP_SHELL))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== PAGE_CACHE && key !== ASSET_CACHE)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("push", (event) => {
  if (!event.data) return;

  let payload = { title: "E0 Finder", body: "Fuel alert", url: "/" };
  try {
    payload = { ...payload, ...event.data.json() };
  } catch {
    payload.body = event.data.text();
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/icons/icon.svg",
      badge: "/icons/icon.svg",
      data: { url: payload.url ?? "/" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url ?? "/";
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clients) => {
        for (const client of clients) {
          if ("focus" in client) {
            client.navigate(url);
            return client.focus();
          }
        }
        if (self.clients.openWindow) return self.clients.openWindow(url);
      })
  );
});

async function store(cacheName, request, response, maxEntries) {
  const cache = await caches.open(cacheName);
  await cache.put(request, response);
  const keys = await cache.keys();
  const removable = keys.filter((key) => new URL(key.url).pathname !== "/");
  const excess = keys.length - maxEntries;
  if (excess > 0) {
    await Promise.all(removable.slice(0, excess).map((key) => cache.delete(key)));
  }
}

// The first visit loads its scripts before this worker controls the page, so
// the page sends their URLs to be saved for offline use.
self.addEventListener("message", (event) => {
  if (event.data?.type !== "cache-assets") return;
  event.waitUntil(
    caches.open(ASSET_CACHE).then((cache) =>
      Promise.all(
        event.data.urls.map(async (url) => {
          if (new URL(url).origin !== self.location.origin) return;
          if (!(await cache.match(url))) await cache.add(url).catch(() => {});
        })
      )
    )
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith("/api/")) {
    event.respondWith(
      fetch(request).catch(
        () =>
          new Response(JSON.stringify({ error: "You're offline" }), {
            status: 503,
            headers: { "Content-Type": "application/json" },
          })
      )
    );
    return;
  }

  // Pages: always the current version when online, the saved copy when not.
  if (request.mode === "navigate") {
    // The map reads its query string in the browser, so one saved copy serves all.
    const key = url.pathname === "/" ? "/" : url.pathname + url.search;
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && !PRIVATE_PATHS.test(url.pathname)) {
            event.waitUntil(
              store(PAGE_CACHE, key, response.clone(), MAX_PAGES)
            );
          }
          return response;
        })
        .catch(
          async () =>
            (await caches.match(key)) ??
            new Response(OFFLINE_PAGE, {
              status: 503,
              headers: { "Content-Type": "text/html; charset=utf-8" },
            })
        )
    );
    return;
  }

  // Build assets have content-hashed names, so a saved copy never goes stale.
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ??
          fetch(request).then((response) => {
            if (response.ok) {
              event.waitUntil(
                store(ASSET_CACHE, request, response.clone(), MAX_ASSETS)
              );
            }
            return response;
          })
      )
    );
    return;
  }

  if (APP_SHELL.includes(url.pathname) && !url.search) {
    event.respondWith(
      fetch(request).catch(
        async () => (await caches.match(url.pathname)) ?? Response.error()
      )
    );
  }
});
