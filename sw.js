const CACHE_NAME = "notas-pwa-v15";

// Version changed URLs so an older cache-first worker can serve the new HTML
// without supplying stale styles or scripts during the first online launch.
const APP_SHELL = [
  "./",
  "./index.html",
  "./styles.css?v=15",
  "./app.mjs?v=15",
  "./note-core.mjs?v=15",
  "./note-poller.mjs?v=15",
  "./gestures.mjs?v=15",
  "./screen-awake.mjs?v=12",
  "./characters.mjs",
  "./appearance.mjs?v=11",
  "./image-store.mjs",
  "./artwork-controller.mjs?v=11",
  "./assets/iphone-light-header.jpg",
  "./assets/iphone-light-footer.jpg",
  "./assets/iphone-dark-header.jpg",
  "./assets/iphone-dark-footer.jpg",
  "./assets/android-light-header.jpg",
  "./assets/android-light-footer.jpg",
  "./assets/android-dark-header.jpg",
  "./assets/android-dark-footer.jpg",
  "./assets/roboto-latin.woff2",
  "./assets/roboto-latin-ext.woff2",
  "./manifest.webmanifest",
  "./icons/hacked-notes-180.png",
  "./icons/hacked-notes-192.png",
  "./icons/hacked-notes-512.png",
  "./icons/hacked-notes-maskable-512.png"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_SHELL.map(url => new Request(url, { cache: "reload" }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(key => key.startsWith("notas-pwa-") && key !== CACHE_NAME)
          .map(key => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

// An older tab can still write its previous cache during an upgrade.
const cachedResponse = request => caches.match(request, { cacheName: CACHE_NAME });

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
        .catch(() => cachedResponse(request).then(r => r || cachedResponse("./index.html")))
    );
    return;
  }

  // Recursos estáticos: caché primero, red como respaldo.
  event.respondWith(
    cachedResponse(request).then(cached => {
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
