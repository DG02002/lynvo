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
    : "flex flex-col divide-y divide-border/70"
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
