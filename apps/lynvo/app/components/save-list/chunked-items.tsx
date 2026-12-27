import {
  startTransition,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import type { ReactNode, RefObject } from "react"

import { getRememberedFocusKey } from "~/hooks/use-spatial-navigation"
import type { CSSVariableStyle } from "~/lib/style"
import { cn } from "~/lib/utils"

const CHUNK_SIZE = 60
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

const useIsNear = (
  placeholderRef: RefObject<HTMLElement | null>,
  isNeededNow: boolean
): boolean => {
  const [wasNear, setWasNear] = useState(isNeededNow)
  const isNear = wasNear || isNeededNow

  useEffect(() => {
    const placeholder = placeholderRef.current
    if (isNear || !placeholder) {
      return undefined
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect()
          startTransition(() => setWasNear(true))
        }
      },
      {
        root: findScrollContainer(placeholder),
        rootMargin: MOUNT_DISTANCE,
      }
    )
    observer.observe(placeholder)
    return () => observer.disconnect()
  }, [isNear, placeholderRef])

  return isNear
}

interface ItemChunkProps<Item> {
  readonly items: ReadonlyArray<Item>
  readonly startIndex: number
  readonly className?: string
  readonly isNeededNow: boolean
  readonly renderItem: (item: Item, index: number) => ReactNode
}

const ItemChunk = <Item,>({
  items,
  startIndex,
  className,
  isNeededNow,
  renderItem,
}: ItemChunkProps<Item>) => {
  const chunkRef = useRef<HTMLDivElement>(null)
  const isNear = useIsNear(chunkRef, isNeededNow)
  const placeholderStyle: PlaceholderStyle = {
    "--chunk-share": String(items.length / CHUNK_SIZE),
  }

  return isNear ? (
    <div className={className}>
      {items.map((item, index) => renderItem(item, startIndex + index))}
    </div>
  ) : (
    <div
      ref={chunkRef}
      aria-hidden="true"
      className="h-[calc(var(--chunk-height,5760px)*var(--chunk-share))]"
      style={placeholderStyle}
    />
  )
}

const useChunkHeight = (
  containerRef: RefObject<HTMLElement | null>,
  isChunked: boolean
): void => {
  useLayoutEffect(() => {
    const container = containerRef.current
    const firstChunk = container?.firstElementChild
    if (!isChunked || !container || !firstChunk) {
      return undefined
    }
    const measure = () =>
      container.style.setProperty(
        CHUNK_HEIGHT_VARIABLE,
        `${firstChunk.getBoundingClientRect().height}px`
      )
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(firstChunk)
    return () => observer.disconnect()
  }, [containerRef, isChunked])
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
  const focusKey = useMemo(
    () => getRememberedFocusKey(viewKey) ?? initialKey,
    [viewKey, initialKey]
  )
  useChunkHeight(containerRef, startsNear && chunks.length > 1)

  return (
    <div ref={containerRef} className={cn("flex flex-col", className)}>
      {chunks.map((chunk) => (
        <ItemChunk
          key={chunk.startIndex}
          items={chunk.items}
          startIndex={chunk.startIndex}
          className={chunkClassName}
          isNeededNow={
            (startsNear && chunk.startIndex === 0) ||
            (focusKey !== undefined &&
              chunk.items.some((item) => getKey(item) === focusKey))
          }
          renderItem={renderItem}
        />
      ))}
    </div>
  )
}
