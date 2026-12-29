const previewFrame = (item) => {
  const frame = document.createElement("div")
  frame.className = "relative aspect-2/3 overflow-hidden rounded-2xl bg-muted"
  if (
    typeof item.image === "string" &&
    item.image.startsWith("https://image.tmdb.org/")
  ) {
    const image = new Image()
    image.alt = ""
    image.className = "size-full object-cover"
    image.loading = "lazy"
    image.decoding = "async"
    if (item.poster) {
      image.sizes = "(min-width: 1024px) 14vw, (min-width: 768px) 18vw, 45vw"
      const widths =
        "TVBro" in window && !navigator.connection?.saveData
          ? [342, 500, 780]
          : [154, 185, 342]
      image.srcset = widths
        .map(
          (width) =>
            "https://image.tmdb.org/t/p/w" +
            width +
            item.poster +
            " " +
            width +
            "w"
        )
        .join(", ")
    }
    image.src = item.image
    frame.append(image)
  }
  return frame
}

const appendLabel = (button, title, gallery) => {
  const label = document.createElement("span")
  label.textContent = title
  if (!gallery) {
    label.className = "min-w-0 flex-1 break-words pb-5 text-sm md:text-lg"
    button.append(label)
    return
  }
  const caption = document.createElement("span")
  caption.className = "block px-1 pt-3 text-center"
  label.className = "min-h-12 font-heading text-base break-words line-clamp-2"
  caption.append(label)
  button.append(caption)
}

const renderPreviewItem = (item, gallery) => {
  const button = document.createElement("button")
  button.type = "button"
  button.dataset.navKey = item.key
  button.className = gallery
    ? "w-full"
    : "flex min-h-20 items-center gap-2 px-3 py-4 text-left md:gap-3 md:ps-4 md:pe-20 md:py-5"
  if (gallery) {
    button.append(previewFrame(item))
  } else {
    const icon = document.createElement("span")
    icon.className = "size-10 shrink-0 md:size-14"
    button.append(icon)
  }
  appendLabel(button, item.title, gallery)
  button.addEventListener("focus", () => {
    window.lynvoEarlyFocus = item.key
  })
  button.addEventListener("click", () => {
    window.lynvoEarlyPress = item.key
  })
  return button
}
const moveFocus = (event, grid, gallery) => {
  if (
    !event.key.startsWith("Arrow") ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey
  ) {
    return
  }
  const columns = gallery
    ? getComputedStyle(grid).gridTemplateColumns.split(" ").length
    : 1
  const index = [...grid.children].indexOf(event.target)
  const step = {
    ArrowUp: -columns,
    ArrowDown: columns,
    ArrowLeft: -1,
    ArrowRight: 1,
  }[event.key]
  if (!step || index < 0) {
    return
  }
  event.preventDefault()
  if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
    if (Math.floor(index / columns) !== Math.floor((index + step) / columns)) {
      return
    }
  }
  grid.children[index + step]?.focus()
}
const render = (target, view, items) => {
  const gallery = view === "gallery"
  const container = document.createElement("section")
  const heading = document.createElement("h2")
  heading.className = "font-heading text-2xl font-bold"
  heading.textContent = "Recent"
  if (gallery) {
    heading.id = "save-section-recent"
  }
  const grid = document.createElement("div")
  grid.className = gallery
    ? "grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6"
    : "flex flex-col divide-y divide-border/70"
  grid.addEventListener("keydown", (event) => moveFocus(event, grid, gallery))
  grid.append(...items.map((item) => renderPreviewItem(item, gallery)))
  container.className = "flex flex-col gap-4"
  container.append(heading, grid)
  target.replaceWith(container)
}

const previewKey = (link, view) => {
  if (view === "list") {
    return link.url
  }
  const identity = link.card?.identity
  if (!identity) {
    return "item:" + link.id
  }
  const season =
    identity.seasonNumber === undefined
      ? ""
      : ":S" + String(identity.seasonNumber).padStart(2, "0")
  return identity.mediaKind + ":" + identity.normalizedTitle + season
}

const firstItems = (links, view) => {
  const items = new Map()
  for (const link of links) {
    const key = previewKey(link, view)
    const identity = link.card?.identity
    const known = items.get(key)
    if (known) {
      if (known.year !== identity?.year) {
        return []
      }
      continue
    }
    if (items.size >= 12) {
      continue
    }
    const title = identity?.displayTitle || link.title
    if (!title || !key || link.extractionState !== "complete" || !link.card) {
      return []
    }
    const path = link.artwork?.posterPath
    const image = /^\/[a-zA-Z0-9_-]+\.(?:jpg|png|webp)$/u.test(path)
      ? "https://image.tmdb.org/t/p/w185" + path
      : undefined
    items.set(key, {
      key,
      title,
      image,
      poster: image ? path : undefined,
      year: identity?.year,
    })
  }
  return [...items.values()]
}

const signedIn = () =>
  location.pathname === "/save" &&
  !location.search &&
  /(?:^|; )lynvo_signed_in=1(?:;|$)/.test(document.cookie)
const currentUser = () => JSON.parse(localStorage.getItem("lynvo-session:v1"))
const currentView = () =>
  localStorage.getItem("lynvo:settings:media-view") === "list"
    ? "list"
    : "gallery"

const readEarlyLibrary = async (target, view, user) => {
  const early = window.lynvoEarlyResponses
  if (!early?.links) {
    return
  }
  const [response, session] = await Promise.all([early.links, early.session])
  if (!response?.ok || response.bodyUsed || !target.isConnected) {
    return
  }
  const account = session?.ok ? await session.clone().json() : user
  if (
    response.bodyUsed ||
    !account?.userId ||
    (session && account.status !== "authenticated") ||
    response.headers.get("X-Lynvo-User-Id") !== account.userId
  ) {
    return
  }
  const body = response.json()
  window.lynvoEarlyLibrary = new WeakMap([[response, body]])
  const { links } = await body
  if (
    !target.isConnected ||
    !signedIn() ||
    currentView() !== view ||
    currentUser()?.userId !== user?.userId
  ) {
    return
  }
  const items = firstItems(links, view)
  if (items.length) {
    render(target, view, items)
  }
}

const restore = async () => {
  if (!signedIn()) {
    return
  }
  const target = document.querySelector("[data-library] [role=status]")
  if (!target) {
    return
  }
  const user = currentUser()
  const view = currentView()
  const snapshot = JSON.parse(localStorage.getItem("lynvo-first-screen:v1"))
  if (
    user?.userId &&
    user.userId === snapshot?.userId &&
    snapshot.build === document.currentScript.dataset.build &&
    snapshot.view === view &&
    snapshot.items.length
  ) {
    render(target, view, snapshot.items)
    return
  }
  await readEarlyLibrary(target, view, user)
}
void restore().catch(() => undefined)
