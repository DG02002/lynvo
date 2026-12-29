const CACHE = "lynvo-shell-__BUILD_ID__"
const PRECACHE = __PRECACHE__
const SHELLS = [
  "/save",
  "/settings",
  "/auth/log-in",
  "/auth/sign-in-with-another-device",
]

const shellFor = (path) =>
  SHELLS.find((root) => path === root || path.startsWith(`${root}/`))

self.addEventListener("install", (event) => {
  if ("addRoutes" in event) {
    event.waitUntil(
      event
        .addRoutes([
          {
            condition: {
              urlPattern: "/assets/*",
              requestMethod: "GET",
            },
            source: { cacheName: CACHE },
          },
          {
            condition: {
              urlPattern: { hostname: "image.tmdb.org" },
            },
            source: "network",
          },
          {
            condition: {
              urlPattern: "/api/*",
              requestMethod: "GET",
            },
            source: "network",
          },
          {
            condition: {
              urlPattern: "/api/data/*",
            },
            source: "network",
          },
        ])
        .catch(() => undefined)
    )
  }

  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE)
      const names = (await caches.keys()).filter(
        (name) => name.startsWith("lynvo-shell-") && name !== CACHE
      )
      const previous = await Promise.all(names.map((name) => caches.open(name)))
      await Promise.all(
        PRECACHE.map(async (path) => {
          if (path.startsWith("/assets/")) {
            const cached = (
              await Promise.all(previous.map((source) => source.match(path)))
            ).find(Boolean)
            if (cached) {
              await cache.put(path, cached)
              return
            }
            await cache.add(path)
          } else {
            await cache.add(new Request(path, { cache: "reload" }))
          }
        })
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

const parseShare = (value) => {
  const match =
    typeof value === "string" &&
    value.match(/https?:\/\/[^\s<>"']+/i)?.[0].replace(/[.,!?;:]+$/, "")
  if (!match || match.length > 4096) {
    return undefined
  }
  try {
    return new URL(match).href
  } catch {
    return undefined
  }
}
const keepOfflineShare = async (request) => {
  const target = new URL("/save", self.location.origin)
  try {
    const form = await request.formData()
    const shared =
      parseShare(form.get("url")) ??
      parseShare(form.get("text")) ??
      parseShare(form.get("title"))
    if (shared) {
      target.hash = "share=" + encodeURIComponent(shared)
    }
  } catch {
    return Response.redirect(target.href, 303)
  }
  return Response.redirect(target.href, 303)
}
self.addEventListener("fetch", (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (
    !navigator.onLine &&
    request.method === "POST" &&
    url.origin === self.location.origin &&
    url.pathname === "/api/share"
  ) {
    event.respondWith(keepOfflineShare(request))
    return
  }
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
