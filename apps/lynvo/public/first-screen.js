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
    image.src = item.image
    frame.append(image)
  }
  return frame
}

const renderPreviewItem = (item, gallery) => {
  const button = document.createElement("button")
  button.type = "button"
  button.dataset.navKey = item.key
  button.className = gallery ? "w-full" : "flex min-h-20 items-center px-4"
  if (gallery) {
    button.append(previewFrame(item))
  }
  const label = document.createElement("span")
  label.className = "block min-h-12 pt-3 line-clamp-2"
  label.textContent = item.title
  button.append(label)
  button.addEventListener("focus", () => {
    window.lynvoEarlyFocus = item.key
  })
  button.addEventListener("click", () => {
    window.lynvoEarlyPress = item.key
  })
  return button
}
const show = () => {
  if (
    location.pathname !== "/save" ||
    location.search ||
    !/(?:^|; )lynvo_signed_in=1(?:;|$)/.test(document.cookie)
  ) {
    return
  }
  const user = JSON.parse(localStorage.getItem("lynvo-session:v1"))
  const snapshot = JSON.parse(localStorage.getItem("lynvo-first-screen:v1"))
  const view =
    localStorage.getItem("lynvo:settings:media-view") === "list"
      ? "list"
      : "gallery"
  if (
    !user?.userId ||
    user.userId !== snapshot?.userId ||
    snapshot.build !== document.currentScript.dataset.build ||
    snapshot.view !== view ||
    !snapshot.items.length
  ) {
    return
  }
  const gallery = view === "gallery"
  const container = document.createElement("section")
  const heading = document.createElement("h2")
  heading.className = "font-heading text-2xl font-bold"
  heading.textContent = "Recent"
  const grid = document.createElement("div")
  grid.className = gallery
    ? "grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6"
    : "flex flex-col"
  grid.append(...snapshot.items.map((item) => renderPreviewItem(item, gallery)))
  container.className = "flex flex-col gap-4"
  container.append(heading, grid)
  document.querySelector("[data-library] [role=status]")?.replaceWith(container)
}
const restore = () => {
  try {
    show()
  } catch {
    return
  }
}
restore()
