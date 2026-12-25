// Lumina English Service Worker
// Safe static caching for PWA & faster repeat loads without interfering with APIs or Auth.

const STATIC_CACHE = "lumina-static-v1";
const ASSET_CACHE = "lumina-assets-v1";
const PAGE_CACHE = "lumina-pages-v1";
const ALLOWED_CACHES = new Set([STATIC_CACHE, ASSET_CACHE, PAGE_CACHE]);

const MAX_STATIC_ENTRIES = 260;
const NAV_NETWORK_TIMEOUT_MS = 2500;

const CACHEABLE_PAGES = new Set([
  "/",
  "/vocab",
  "/grammar",
  "/reading",
  "/listening",
  "/speaking",
  "/mistakes",
]);

async function trimCache(cacheName, maxEntries) {
  try {
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    if (keys.length <= maxEntries) return;
    const excess = keys.length - maxEntries;
    for (let i = 0; i < excess; i++) {
      await cache.delete(keys[i]);
    }
  } catch {
    // ignore cache trim failures
  }
}

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      try {
        const names = await caches.keys();
        await Promise.all(
          names.map((name) => (ALLOWED_CACHES.has(name) ? Promise.resolve() : caches.delete(name)))
        );
        await trimCache(STATIC_CACHE, MAX_STATIC_ENTRIES);
      } catch {
        // ignore cleanup errors
      }
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Never intercept cross-origin requests (Supabase, TTS endpoints, CDNs, etc.)
  if (url.origin !== self.location.origin) return;

  const { pathname } = url;

  // Never intercept APIs, SW script, dev HMR, or auth/admin routes
  if (
    pathname.startsWith("/api/") ||
    pathname === "/sw.js" ||
    pathname.startsWith("/_next/webpack-hmr") ||
    pathname.startsWith("/login") ||
    pathname.startsWith("/admin")
  ) {
    return;
  }

  // 1. Immutable hashed Next.js static bundles (JS / CSS / fonts / media): Cache-First
  if (pathname.startsWith("/_next/static/")) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(STATIC_CACHE);
        const cached = await cache.match(request);
        if (cached) return cached;

        try {
          const res = await fetch(request);
          if (res && res.ok && res.status === 200 && res.type === "basic") {
            event.waitUntil(
              cache
                .put(request, res.clone())
                .then(() => trimCache(STATIC_CACHE, MAX_STATIC_ENTRIES))
                .catch(() => {})
            );
          }
          return res;
        } catch {
          return Response.error();
        }
      })()
    );
    return;
  }

  // 2. Icons & PWA manifest: Stale-While-Revalidate
  if (
    pathname.startsWith("/icons/") ||
    pathname === "/manifest.webmanifest" ||
    pathname === "/icon.svg" ||
    pathname === "/favicon.ico"
  ) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(ASSET_CACHE);
        const cached = await cache.match(request);
        const refresh = fetch(request)
          .then((res) => {
            if (res && res.ok && res.status === 200 && res.type === "basic") {
              cache.put(request, res.clone()).catch(() => {});
            }
            return res;
          })
          .catch(() => null);

        if (cached) {
          event.waitUntil(refresh);
          return cached;
        }
        const fresh = await refresh;
        return fresh || new Response("", { status: 404 });
      })()
    );
    return;
  }

  // 3. Static learning page HTML navigations: Network-First with fast timeout fallback to cache
  if (request.mode === "navigate" && CACHEABLE_PAGES.has(pathname)) {
    const cacheKey = new Request(`${url.origin}${pathname}`);
    event.respondWith(
      (async () => {
        const cache = await caches.open(PAGE_CACHE);
        const cached = await cache.match(cacheKey);

        const networkPromise = fetch(request)
          .then((res) => {
            if (
              res &&
              res.ok &&
              res.status === 200 &&
              res.type === "basic" &&
              !res.redirected
            ) {
              cache.put(cacheKey, res.clone()).catch(() => {});
            }
            return res;
          })
          .catch(() => null);

        if (!cached) {
          const fresh = await networkPromise;
          if (fresh) return fresh;
          const rootFallback = await cache.match(new Request(`${url.origin}/`));
          if (rootFallback) return rootFallback;
          return new Response("Offline", { status: 503, statusText: "Offline" });
        }

        const healthyNetworkPromise = networkPromise.then((res) =>
          res && (res.ok || (res.status >= 300 && res.status < 400)) ? res : null
        );

        const winner = await Promise.race([
          healthyNetworkPromise,
          new Promise((resolve) => setTimeout(() => resolve("__TIMEOUT__"), NAV_NETWORK_TIMEOUT_MS)),
        ]);

        if (winner && winner !== "__TIMEOUT__") {
          return winner;
        }

        // Still let network finish updating cache in background for next open
        event.waitUntil(networkPromise.catch(() => {}));
        return cached;
      })()
    );
  }
});
