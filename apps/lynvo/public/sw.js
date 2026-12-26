const CACHE = "lynvo-assets-v2"

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting())
})

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      await caches.delete("lynvo-shell-v1")
      await self.clients.claim()
    })()
  )
})

self.addEventListener("fetch", (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (
    request.method !== "GET" ||
    request.mode === "navigate" ||
    url.origin !== self.location.origin ||
    !url.pathname.startsWith("/assets/") ||
    url.search ||
    request.headers.has("range")
  ) {
    return
  }
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE).catch(() => null)
      const hit = await cache?.match(request)
      if (hit) {
        return hit
      }
      const response = await fetch(request)
      const policy = response.headers.get("cache-control") ?? ""
      if (
        cache &&
        response.status === 200 &&
        !response.redirected &&
        /\bimmutable\b/i.test(policy) &&
        !/private|no-store/i.test(policy) &&
        !response.headers.get("content-type")?.includes("text/html")
      ) {
        event.waitUntil(
          cache.put(request, response.clone()).catch(() => undefined)
        )
      }
      return response
    })()
  )
})
