{
  const root = document.documentElement
  let stored
  try {
    stored =
      localStorage.getItem("lynvo-theme") ?? localStorage.getItem("theme")
  } catch {
    stored = null
  }
  const dark =
    stored === "dark" ||
    (stored !== "light" && matchMedia("(prefers-color-scheme: dark)").matches)
  root.classList.toggle("dark", dark)
  root.style.colorScheme = dark ? "dark" : "light"
  if (location.pathname === "/") {
    const hero = "/images/homepage/home-hero-app"
    const theme = dark ? "-dark" : ""
    const sources = [
      {
        media: "(max-width: 639px)",
        stem: `${hero}-phone${theme}`,
        widths: [828, 1236],
      },
      {
        media: "(min-width: 640px)",
        stem: `${hero}${theme}`,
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
  if (location.pathname.startsWith("/save")) {
    const isItemOpen =
      location.pathname.startsWith("/save/folder/") ||
      new URLSearchParams(location.search).has("group")
    let hasLibrary
    try {
      hasLibrary = Object.keys(localStorage).some((key) =>
        key.startsWith("lynvo-links-snapshot:v1:")
      )
    } catch {
      hasLibrary = false
    }
    if (isItemOpen) {
      root.dataset.saveShell = "item"
    } else if (hasLibrary) {
      root.dataset.saveShell = "library"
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
