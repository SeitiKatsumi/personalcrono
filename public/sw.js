/*
 * Static application shell only. The production build injects an exact asset
 * list and its content hash. API responses, documents and race data stay out.
 */
const CACHE_PREFIX = "personal-crono-shell-";
const CACHE = `${CACHE_PREFIX}__PWA_BUILD_ID__`;
const PRECACHE = [/*__PWA_PRECACHE__*/];
const STATIC_PATHS = new Set(PRECACHE);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      cache.addAll(
        PRECACHE.map((path) => new Request(path, { cache: "reload" })),
      ),
    ),
  );
  // An update waits for the operator or for every existing window to close.
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key.startsWith("personal-crono-") && key !== CACHE)
          .map((key) => caches.delete(key)),
      ))
      .then(() => self.clients.claim()),
  );
});

function unavailable(message) {
  return new Response(message, {
    status: 503,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

async function applicationNavigation(request) {
  try {
    const response = await fetch(request);
    if (response.status < 500) return response;
  } catch {
    // Offline navigation still opens the installed shell, without saved data.
  }
  const cache = await caches.open(CACHE);
  return (await cache.match("/index.html")) || unavailable(
    "Abra o Meu Personal Crono com conexão para concluir a instalação offline.",
  );
}

async function staticResource(path, request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(path);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response.ok && response.type === "basic") {
      await cache.put(path, response.clone());
    }
    return response;
  } catch {
    return unavailable("Recurso estático indisponível offline.");
  }
}

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (
    event.request.method !== "GET" || url.origin !== self.location.origin ||
    url.pathname === "/api" || url.pathname.startsWith("/api/") ||
    url.pathname === "/docs" || url.pathname.startsWith("/docs/")
  ) return;

  if (event.request.mode === "navigate") {
    event.respondWith(applicationNavigation(event.request));
  } else if (STATIC_PATHS.has(url.pathname)) {
    event.respondWith(staticResource(url.pathname, event.request));
  }
});
