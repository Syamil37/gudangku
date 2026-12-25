const CACHE_NAME = "gudangku-static-v3.4";
const STATIC_ASSETS = [
  "./",
  "./index.html",
  "./style.css?v=3.4",
  "./js/app.js?v=3.4",
  "./js/api.js",
  "./js/state.js",
  "./js/ui.js",
  "./js/pages.js",
  "./manifest.json",
  "./icon.svg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(STATIC_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  // Hanya cache aset statis same-origin, lewati request API backend
  if (url.origin !== self.location.origin || url.pathname.includes("/api/")) {
    return;
  }

  // Strategi network-first dengan fallback cache agar selalu up-to-date saat online
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() =>
        caches.match(request).then((cached) => cached || caches.match("./index.html"))
      )
  );
});
