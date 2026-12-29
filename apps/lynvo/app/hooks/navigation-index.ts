import { flushSync } from "react-dom"

import { ENABLED_ROW, MOUNT_CHUNK_EVENT } from "~/lib/navigation-keys"
import type { Direction } from "~/lib/spatial-focus"
export const createNavigationIndex = (container: HTMLElement) => {
  let rows: Array<HTMLElement> = []
  const positions = new Map<Element, number>()
  let columns = 1
  const neighbors = new Map<Element, { up?: Element; down?: Element }>()
  const resize = () => {
    const chunk = container.querySelector("[data-nav-chunk]:not([aria-hidden])")
    const template = chunk && getComputedStyle(chunk).gridTemplateColumns
    columns = template && template !== "none" ? template.split(" ").length : 1
  }
  const update = () => {
    const chunks = [...container.querySelectorAll("[data-nav-chunk]")]
    neighbors.clear()
    chunks.forEach((chunk, index) =>
      neighbors.set(chunk, { up: chunks[index - 1], down: chunks[index + 1] })
    )
    rows = [...container.querySelectorAll<HTMLElement>(ENABLED_ROW)]
    positions.clear()
    rows.forEach((row, index) => positions.set(row, index))
  }
  update()
  resize()
  const changes = new MutationObserver((records) => {
    if (
      records.some(
        (record) =>
          record.type === "attributes" ||
          [...record.removedNodes, ...record.addedNodes].some(
            (node) =>
              node.nodeType === 1 &&
              ((node as Element).matches("[data-nav-key],[data-nav-chunk]") ||
                (node as Element).querySelector("[data-nav-key]"))
          )
      )
    ) {
      update()
    }
  })
  changes.observe(container, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: [
      "data-nav-key",
      "disabled",
      "aria-disabled",
      "data-disabled",
      "tabindex",
      "data-nav-chunk",
    ],
  })
  let width = container.clientWidth
  const sizes = new ResizeObserver(() => {
    if (width !== container.clientWidth) {
      width = container.clientWidth
      resize()
    }
  })
  sizes.observe(container)
  return {
    isFirstRow: (element: Element) => {
      const index = positions.get(element)
      return index !== undefined && index < columns
    },
    disconnect: () => {
      changes.disconnect()
      sizes.disconnect()
    },
    target: (current: Element, direction: Direction, page: boolean) => {
      if (direction === "up" || direction === "down") {
        const chunk = current.closest("[data-nav-chunk]")
        const adjacent = chunk ? neighbors.get(chunk)?.[direction] : undefined
        if (adjacent?.getAttribute("aria-hidden") === "true") {
          flushSync(() => {
            adjacent.dispatchEvent(new Event(MOUNT_CHUNK_EVENT))
          })
          update()
        }
      }
      const index = positions.get(current)
      if (index === undefined) {
        return undefined
      }
      if (direction === "left" || direction === "right") {
        const next = index + (direction === "left" ? -1 : 1)
        return Math.floor(index / columns) === Math.floor(next / columns)
          ? rows[next]
          : undefined
      }
      const jump = columns === 1 ? 5 : 2
      const step = page ? jump : 1
      const row = Math.floor(index / columns)
      const last = Math.floor((rows.length - 1) / columns)
      const next = Math.min(
        last,
        Math.max(0, row + (direction === "up" ? -step : step))
      )
      return next === row
        ? undefined
        : rows[Math.min(rows.length - 1, next * columns + (index % columns))]
    },
  }
}
