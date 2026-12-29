import { useEffect } from "react"

import { writeStorageItem, removeStorageItem } from "~/lib/browser-storage"
import { TMDB_IMAGE_BASE_URL } from "~/lib/constants"
import { getSessionUser } from "~/lib/session-store"
import { whenIdle } from "~/lib/when-idle"
const key = "lynvo-first-screen:v1"
const MAX_PREVIEW_BYTES = 150_000
type PreviewView = "list" | "gallery"
const capture = (container: HTMLElement, userId: string, view: PreviewView) => {
  if (
    userId !== getSessionUser()?.userId ||
    location.pathname !== "/save" ||
    location.search
  ) {
    return
  }
  const chunk = container.querySelector<HTMLElement>("[data-nav-chunk]")
  if (!chunk || chunk.getAttribute("aria-hidden") === "true") {
    return
  }
  const gallery = view === "gallery"
  const columns = gallery
    ? getComputedStyle(chunk).gridTemplateColumns.split(" ").length
    : 1
  const first = chunk.firstElementChild?.getBoundingClientRect()
  if (!first?.height) {
    removeStorageItem(key)
    return
  }
  const count = columns * (1 + Math.ceil(innerHeight / first.height))
  const items = [...chunk.children].slice(0, count).flatMap((row) => {
    const button = row.querySelector<HTMLElement>("[data-nav-key]")
    const title = row.getAttribute("data-preview-title")
    if (
      !title ||
      !button ||
      row.getAttribute("data-extraction-state") !== "complete" ||
      row.hasAttribute("data-highlighted")
    ) {
      return []
    }
    const image = row.querySelector("img")
    return [
      {
        key: button.dataset.navKey,
        title,
        image:
          image?.naturalWidth &&
          image.currentSrc.startsWith(TMDB_IMAGE_BASE_URL + "/")
            ? image.currentSrc
            : undefined,
      },
    ]
  })
  const snapshot = JSON.stringify({
    userId,
    build: __BUILD_TIME__,
    view,
    items,
  })
  if (
    !items.length ||
    new Blob([snapshot]).size > MAX_PREVIEW_BYTES ||
    !writeStorageItem(key, snapshot)
  ) {
    removeStorageItem(key)
  }
}
export const useFirstScreen = (
  items: ReadonlyArray<unknown>,
  view: PreviewView
) => {
  useEffect(() => {
    const user = getSessionUser()
    const container = document.querySelector<HTMLElement>("[data-library]")
    if (!user || !container) {
      return undefined
    }
    if (!items.length) {
      removeStorageItem(key)
      return undefined
    }
    let active = true
    const save = () => {
      if (active) {
        capture(container, user.userId, view)
      }
    }
    let scheduled = false
    const schedule = () => {
      if (!scheduled) {
        scheduled = true
        whenIdle(() => {
          scheduled = false
          save()
        })
      }
    }
    const observer = new MutationObserver(schedule)
    observer.observe(container, {
      subtree: true,
      attributes: true,
      attributeFilter: [
        "data-extraction-state",
        "data-preview-title",
        "data-highlighted",
      ],
    })
    container.addEventListener("load", schedule, true)
    schedule()
    window.addEventListener("pagehide", save)
    return () => {
      observer.disconnect()
      container.removeEventListener("load", schedule, true)
      active = false
      window.removeEventListener("pagehide", save)
    }
  }, [items, view])
}
