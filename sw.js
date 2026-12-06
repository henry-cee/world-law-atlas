const CACHE_PREFIX = "world-law-atlas-shell-";
const CACHE_NAME = CACHE_PREFIX + "v7";
const APP_FILES = [
  "./",
  "./index.html",
  "./styles.css?v=5",
  "./app.js?v=7",
  "./manifest.webmanifest",
  "./icon.svg",
  "./data/world-jurisdictions.json",
  "./data/nigeria-administrative-divisions.json",
  "./data/nigeria-populated-places.json",
  "./data/legal/registry.json"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_FILES))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Network-first means users get new shared data and assets without reinstalling.
  event.respondWith(
    fetch(new Request(request, { cache: "no-store" }))
      .then((response) => {
        if (response.ok && response.type === "basic") {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(async () => (await caches.match(request)) || Response.error())
  );
});
