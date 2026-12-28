{
  const root = document.documentElement
  const { pathname } = location
  let stored
  try {
    stored = Object.fromEntries(
      ["lynvo-theme", "theme", "lynvo-session:v1", "lynvo-library-saved"].map(
        (key) => [key, localStorage.getItem(key)]
      )
    )
  } catch {
    stored = {}
  }
  const theme = stored["lynvo-theme"] ?? stored.theme
  const dark =
    theme === "dark" ||
    (theme !== "light" && matchMedia("(prefers-color-scheme: dark)").matches)
  root.classList.toggle("dark", dark)
  root.style.colorScheme = dark ? "dark" : "light"
  document.querySelector('meta[name="theme-color"]').content = dark
    ? "#000000"
    : "#ffffff"
  if (pathname === "/") {
    const hero = "/images/homepage/home-hero-app"
    const variant = dark ? "-dark" : ""
    const sources = [
      {
        media: "(max-width: 639px)",
        stem: `${hero}-phone${variant}`,
        widths: [828, 1236],
      },
      {
        media: "(min-width: 640px)",
        stem: `${hero}${variant}`,
        widths: [828, 1280, 1920, 2940],
      },
    ]
    for (const { media, stem, widths } of sources) {
      const imageSrcset = widths
        .map((width) => `${stem}-${width}.avif ${width}w`)
        .join(", ")
      const link = document.createElement("link")
      Object.assign(link, {
        rel: "preload",
        as: "image",
        type: "image/avif",
        fetchPriority: "high",
        media,
        imageSizes: "100vw",
        imageSrcset,
      })
      document.head.append(link)
    }
  }
  const isSavePage = pathname.startsWith("/save")
  const hasLibrary = Boolean(stored["lynvo-library-saved"])
  if (isSavePage) {
    const isItemOpen =
      pathname.startsWith("/save/folder/") ||
      new URLSearchParams(location.search).has("group")
    if (isItemOpen) {
      root.dataset.saveShell = "item"
    } else if (hasLibrary) {
      root.dataset.saveShell = "library"
    }
  }
  if (/(?:^|; )lynvo_signed_in=1(?:;|$)/.test(document.cookie)) {
    const isAppPage = isSavePage || pathname.startsWith("/settings")
    const early = {
      session:
        isAppPage && !stored["lynvo-session:v1"] && "/api/auth/session/status",
      links: isSavePage && !hasLibrary && "/api/data/links",
    }
    window.lynvoEarlyResponses = {}
    for (const [name, path] of Object.entries(early)) {
      if (path) {
        window.lynvoEarlyResponses[name] = fetch(path, {
          cache: "no-store",
          credentials: "same-origin",
          headers: { Accept: "application/json" },
        }).catch(() => undefined)
      }
    }
  }
  if ("TVBro" in window) {
    root.dataset.lynvoClientProfile = "tvbro-android-tv"
  }

  const reloadKey = "lynvo:chunk-reload"
  const recover = async ({ target }) => {
    const isBlocking =
      target.tagName === "SCRIPT" || target.rel === "stylesheet"
    const url = isBlocking && (target.src || target.href)
    if (!url || !new URL(url).pathname.startsWith("/assets/")) {
      return
    }
    try {
      if (Date.now() - Number(sessionStorage.getItem(reloadKey)) < 60_000) {
        return
      }
      sessionStorage.setItem(reloadKey, String(Date.now()))
    } catch {
      return
    }
    const files = document.querySelectorAll(
      'script[src^="/assets/"], link[href^="/assets/"]'
    )
    await Promise.allSettled(
      [...files].map((file) =>
        fetch(file.src || file.href, { cache: "reload" })
      )
    )
    location.reload()
  }
  addEventListener("error", (event) => void recover(event), true)
}
