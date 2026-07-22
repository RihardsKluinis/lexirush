/* LexiRush service worker — app-shell caching for offline review.
   Strategy:
   - precache the shell routes on install
   - cache-first for immutable build assets (/_next/static)
   - network-first with cache fallback for pages (so deploys win when online)
*/

const VERSION = "lexirush-v2";
const SHELL = ["/", "/home", "/games", "/profile", "/settings", "/manifest.webmanifest", "/icon.svg"];
const AUDIO = "lexirush-audio-v1"; // separate, never version-purged

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      // keep the current shell version AND the audio cache across deploys
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== AUDIO).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // native audio (bundled clips + the TTS proxy): cache-first, kept offline
  // in a dedicated cache so a played word never needs the network again
  if (url.pathname.startsWith("/tts/") || url.pathname.startsWith("/api/tts")) {
    event.respondWith(
      caches.open(AUDIO).then((cache) =>
        cache.match(request).then(
          (hit) =>
            hit ||
            fetch(request).then((res) => {
              if (res.ok) cache.put(request, res.clone());
              return res;
            })
        )
      )
    );
    return;
  }

  // immutable build assets: cache-first
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ||
          fetch(request).then((res) => {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(request, copy));
            return res;
          })
      )
    );
    return;
  }

  // pages & other same-origin GETs: network-first, cache fallback
  event.respondWith(
    fetch(request)
      .then((res) => {
        if (res.ok && (request.mode === "navigate" || url.pathname.startsWith("/icon"))) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(request, copy));
        }
        return res;
      })
      .catch(() =>
        caches.match(request).then((hit) => hit || (request.mode === "navigate" ? caches.match("/home") : Response.error()))
      )
  );
});
