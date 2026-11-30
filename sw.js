const CACHE_NAME = "notas-pwa-v8";

const APP_SHELL = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.mjs",
  "./note-core.mjs",
  "./note-poller.mjs",
  "./characters.mjs",
  "./appearance.mjs",
  "./image-store.mjs",
  "./artwork-controller.mjs",
  "./assets/iphone-light-header.jpg",
  "./assets/iphone-light-footer.jpg",
  "./assets/iphone-dark-header.jpg",
  "./assets/iphone-dark-footer.jpg",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-icon.png"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL))
  );
  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(key => key.startsWith("notas-pwa-") && key !== CACHE_NAME)
          .map(key => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);

  // La API debe consultarse siempre en red y nunca desde caché.
  if (url.hostname === "appmaz.vip") {
    event.respondWith(fetch(request));
    return;
  }

  // Solo gestionamos recursos GET de la propia PWA.
  if (request.method !== "GET" || url.origin !== self.location.origin) {
    return;
  }

  // HTML: prioriza red para que los cambios de GitHub aparezcan al actualizar.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then(response => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
          return response;
        })
        .catch(() => caches.match(request).then(r => r || caches.match("./index.html")))
    );
    return;
  }

  // Recursos estáticos: caché primero, red como respaldo.
  event.respondWith(
    caches.match(request).then(cached => {
      if (cached) return cached;
      return fetch(request).then(response => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
        }
        return response;
      });
    })
  );
});
