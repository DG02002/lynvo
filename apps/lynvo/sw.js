const CACHE = "lynvo-shell-__BUILD_ID__"
const PRECACHE = __PRECACHE__
const SHELLS = ["/save", "/settings"]

const shellFor = (path) =>
  SHELLS.find((root) => path === root || path.startsWith(`${root}/`))

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE)
      await cache.addAll(
        PRECACHE.map((path) =>
          path.startsWith("/assets/")
            ? path
            : new Request(path, { cache: "reload" })
        )
      )
    })()
  )
})

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys()
      await Promise.all(
        names
          .filter((name) => name.startsWith("lynvo-") && name !== CACHE)
          .map((name) => caches.delete(name))
      )
      await self.clients.claim()
    })()
  )
})

self.addEventListener("message", (event) => {
  if (event.data === "activate-update") {
    event.waitUntil(self.skipWaiting())
  }
})

const respondFromCache = async (key, request) => {
  const cache = await caches.open(CACHE)
  const hit = await cache.match(key)
  return hit ?? fetch(request)
}

self.addEventListener("fetch", (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/") ||
    request.headers.has("range")
  ) {
    return
  }
  const key =
    request.mode === "navigate"
      ? shellFor(url.pathname)
      : PRECACHE.find((path) => path === url.pathname + url.search)
  if (key) {
    event.respondWith(respondFromCache(key, request))
  }
})
