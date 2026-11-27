// Makes the app's own files open without a connection. It never touches /api: sales, stock, money
// and every figure always come from the server, and nothing is queued to be sent later.
const CACHE = "bolpay-shell-v1";
const SHELL = ["/", "/manifest.webmanifest", "/favicon.svg", "/icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

const keep = async (key, response) => {
  if (response.ok) (await caches.open(CACHE)).put(key, response.clone());
  return response;
};

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api")) return;

  if (request.mode === "navigate") {
    // The newest page when connected; the saved one when not.
    event.respondWith(fetch(request).then((res) => keep("/", res)).catch(() => caches.match("/")));
  } else if (url.pathname.startsWith("/assets/")) {
    // Build files carry a hash in their name, so a saved copy is never stale.
    event.respondWith(caches.match(request).then((hit) => hit ?? fetch(request).then((res) => keep(request, res))));
  } else if (SHELL.includes(url.pathname)) {
    event.respondWith(fetch(request).then((res) => keep(request, res)).catch(() => caches.match(request)));
  }
});
