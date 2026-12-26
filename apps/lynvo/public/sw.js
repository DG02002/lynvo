const CACHE = "lynvo-shell-v1"
const SHELLS = ["/", "/save", "/settings"]
const shellFor = (path) =>
  SHELLS.find((root) => path === root || path.startsWith(`${root}/`))

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELLS)))
})

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter((name) => name.startsWith("lynvo-shell-") && name !== CACHE)
            .map((name) => caches.delete(name))
        )
      )
  )
})

self.addEventListener("fetch", (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/")
  ) {
    return
  }
  const key = request.mode === "navigate" ? shellFor(url.pathname) : undefined
  if (!key) {
    return
  }
  event.respondWith(
    caches
      .open(CACHE)
      .then((cache) => cache.match(key))
      .then((hit) => hit ?? fetch(request))
  )
})
