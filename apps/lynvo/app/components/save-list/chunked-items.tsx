import {
  startTransition,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"
import type { ReactNode, RefObject } from "react"

import { getRememberedFocusKey } from "~/hooks/use-spatial-navigation"
import { getRootNavKey, MOUNT_CHUNK_EVENT } from "~/lib/navigation-keys"
import { getReducedVisualEffectsEnabled } from "~/lib/settings/reduced-visual-effects-preference"
import type { CSSVariableStyle } from "~/lib/style"
import { cn } from "~/lib/utils"

const CHUNK_RECLAIM_DELAY_MS = 250
const ACTIVE_CONTENT =
  "[data-expanded-row],[aria-checked=true],[aria-expanded=true],[data-popup-open],[aria-selected=true],input:checked"
const CHUNK_SIZE = 30
const MOUNT_DISTANCE = "1500px 0px"
const CHUNK_HEIGHT_VARIABLE = "--chunk-height"

type PlaceholderStyle = CSSVariableStyle<"--chunk-share">

const findScrollContainer = (element: HTMLElement): HTMLElement | null => {
  let parent = element.parentElement
  while (parent && parent !== document.body) {
    if (
      parent.scrollHeight > parent.clientHeight &&
      /auto|scroll/.test(getComputedStyle(parent).overflowY)
    ) {
      return parent
    }
    parent = parent.parentElement
  }
  return null
}

const trackDrag = (change: (active: boolean) => void) => {
  const start = () => change(true)
  const end = () => change(false)
  window.addEventListener("pointerdown", start, true)
  window.addEventListener("pointerup", end, true)
  window.addEventListener("pointercancel", end, true)
  return () => {
    window.removeEventListener("pointerdown", start, true)
    window.removeEventListener("pointerup", end, true)
    window.removeEventListener("pointercancel", end, true)
  }
}
const useIsNear = (
  placeholderRef: RefObject<HTMLElement | null>,
  viewKey: string,
  {
    startsNear,
    hasFocusKey,
  }: Pick<ItemChunkProps<unknown>, "startsNear" | "hasFocusKey">
): boolean => {
  const [wasNear, setWasNear] = useState(startsNear || hasFocusKey)
  const [previousHasFocusKey, setPreviousHasFocusKey] = useState(hasFocusKey)
  if (previousHasFocusKey !== hasFocusKey) {
    setPreviousHasFocusKey(hasFocusKey)
    if (hasFocusKey) {
      setWasNear(true)
    }
  }

  useEffect(() => {
    const placeholder = placeholderRef.current
    if (!placeholder) {
      return undefined
    }
    let timer: ReturnType<typeof setTimeout>
    let near = true
    let dragging = false
    const remove = () => {
      const key = getRootNavKey(getRememberedFocusKey(viewKey) ?? "")
      if (
        near ||
        dragging ||
        placeholder.contains(document.activeElement) ||
        placeholder.querySelector(ACTIVE_CONTENT) ||
        (key &&
          placeholder.querySelector('[data-nav-key="' + CSS.escape(key) + '"]'))
      ) {
        return
      }
      setWasNear(false)
    }
    const postpone = () => {
      clearTimeout(timer)
      if (!near && !dragging) {
        timer = setTimeout(remove, CHUNK_RECLAIM_DELAY_MS)
      }
    }
    const stopTracking = trackDrag((active) => {
      dragging = active
      postpone()
    })
    const show = () => setWasNear(true)
    placeholder.addEventListener(MOUNT_CHUNK_EVENT, show)
    window.addEventListener("scroll", postpone, true)
    window.addEventListener("keydown", postpone)
    const observer = new IntersectionObserver(
      (entries) => {
        near = entries.at(-1)?.isIntersecting ?? false
        postpone()
        if (near) {
          startTransition(() => setWasNear(true))
        }
      },
      {
        root: findScrollContainer(placeholder),
        rootMargin: getReducedVisualEffectsEnabled()
          ? "600px 0px"
          : MOUNT_DISTANCE,
      }
    )
    observer.observe(placeholder)
    return () => {
      stopTracking()
      observer.disconnect()
      clearTimeout(timer)
      placeholder.removeEventListener(MOUNT_CHUNK_EVENT, show)
      window.removeEventListener("scroll", postpone, true)
      window.removeEventListener("keydown", postpone)
    }
  }, [viewKey, placeholderRef])

  return wasNear
}

interface ItemChunkProps<Item> {
  readonly items: ReadonlyArray<Item>
  readonly startIndex: number
  readonly className?: string
  readonly viewKey: string
  readonly startsNear: boolean
  readonly hasFocusKey: boolean
  readonly renderItem: (item: Item, index: number) => ReactNode
}

const ItemChunk = <Item,>({
  items,
  startIndex,
  className,
  startsNear,
  hasFocusKey,
  viewKey,
  renderItem,
}: ItemChunkProps<Item>) => {
  const chunkRef = useRef<HTMLDivElement>(null)
  const isNear = useIsNear(chunkRef, viewKey, { startsNear, hasFocusKey })
  const placeholderStyle: PlaceholderStyle = {
    "--chunk-share": String(items.length / CHUNK_SIZE),
  }

  useLayoutEffect(() => {
    const chunk = chunkRef.current
    if (!isNear || !chunk) {
      return undefined
    }
    const measure = () => {
      const { height } = chunk.getBoundingClientRect()
      if (height > 0) {
        chunk.style.setProperty("--measured-height", height + "px")
        if (items.length === CHUNK_SIZE) {
          chunk.parentElement?.style.setProperty(
            CHUNK_HEIGHT_VARIABLE,
            height + "px"
          )
        }
      }
    }
    measure()
    let frame = 0
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(measure)
    })
    observer.observe(chunk)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [isNear, items.length])
  return (
    <div
      ref={chunkRef}
      data-nav-chunk=""
      aria-hidden={isNear ? undefined : true}
      className={
        isNear
          ? className
          : "h-[var(--measured-height,calc(var(--chunk-height,2880px)*var(--chunk-share)))]"
      }
      style={placeholderStyle}
    >
      {isNear &&
        items.map((item, index) => renderItem(item, startIndex + index))}
    </div>
  )
}

interface ChunkedItemsProps<Item> {
  readonly items: ReadonlyArray<Item>
  readonly className?: string
  readonly chunkClassName?: string
  readonly getKey: (item: Item) => string
  readonly viewKey: string
  readonly initialKey?: string
  readonly startsNear?: boolean
  readonly renderItem: (item: Item, index: number) => ReactNode
}

export const ChunkedItems = <Item,>({
  items,
  className,
  chunkClassName,
  getKey,
  viewKey,
  initialKey,
  startsNear = true,
  renderItem,
}: ChunkedItemsProps<Item>) => {
  const containerRef = useRef<HTMLDivElement>(null)
  const chunks = Array.from(
    { length: Math.ceil(items.length / CHUNK_SIZE) },
    (_, index) => {
      const startIndex = index * CHUNK_SIZE
      return {
        startIndex,
        items: items.slice(startIndex, startIndex + CHUNK_SIZE),
      }
    }
  )
  const focusKey = getRootNavKey(
    getRememberedFocusKey(viewKey) ?? initialKey ?? ""
  )
  return (
    <div ref={containerRef} className={cn("flex flex-col", className)}>
      {chunks.map((chunk) => (
        <ItemChunk
          viewKey={viewKey}
          key={chunk.startIndex}
          items={chunk.items}
          startIndex={chunk.startIndex}
          className={chunkClassName}
          startsNear={startsNear && chunk.startIndex === 0}
          hasFocusKey={
            Boolean(focusKey) &&
            chunk.items.some((item) => getKey(item) === focusKey)
          }
          renderItem={renderItem}
        />
      ))}
    </div>
  )
}
