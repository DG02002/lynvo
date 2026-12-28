import {
  createContext,
  use,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react"
import type { RefObject } from "react"

interface RowSelection {
  readonly selectedKeys: ReadonlySet<string> | undefined
  readonly start: (key?: string) => void
  readonly toggle: (key: string) => void
}

export const RowSelectionContext = createContext<RowSelection | null>(null)

export const useRowSelection = (): RowSelection | null =>
  use(RowSelectionContext)

interface ListSelectionOptions {
  readonly viewKey: string
  readonly keys: ReadonlyArray<string>
  readonly containerRef: RefObject<HTMLElement | null>
}

export interface ListSelection extends RowSelection {
  readonly isEverySelected: boolean
  readonly toggleEvery: () => void
  readonly stop: () => void
}

interface SelectionState {
  readonly viewKey: string
  readonly keys: ReadonlySet<string>
}

const focusRow = (
  container: HTMLElement | null,
  key: string | undefined
): void => {
  const rows = [
    ...(container?.querySelectorAll<HTMLElement>("[data-nav-key]") ?? []),
  ]
  const row = rows.find(({ dataset }) => dataset.navKey === key) ?? rows[0]
  row?.focus({ preventScroll: true })
}

export const useListSelection = ({
  viewKey,
  keys,
  containerRef,
}: ListSelectionOptions): ListSelection => {
  const [state, setState] = useState<SelectionState>()
  const lastKeyRef = useRef<string>(undefined)
  const wasSelectingRef = useRef(false)
  if (state && state.viewKey !== viewKey) {
    setState(undefined)
  }
  const isSelecting = state?.viewKey === viewKey
  const selectedKeys = isSelecting
    ? new Set(keys.filter((key) => state.keys.has(key)))
    : undefined

  const keepFocus = useEffectEvent(() =>
    focusRow(containerRef.current, lastKeyRef.current)
  )
  useEffect(() => {
    if (wasSelectingRef.current === isSelecting) {
      return undefined
    }
    wasSelectingRef.current = isSelecting
    const frame = requestAnimationFrame(keepFocus)
    return () => cancelAnimationFrame(frame)
  }, [isSelecting])

  const select = (selected: Iterable<string>) =>
    setState({ viewKey, keys: new Set(selected) })
  const isEverySelected =
    keys.length > 0 && selectedKeys?.size === new Set(keys).size

  return {
    selectedKeys,
    isEverySelected,
    start: (key) => {
      lastKeyRef.current = key
      select(key === undefined ? [] : [key])
    },
    toggle: (key) => {
      lastKeyRef.current = key
      const next = new Set(selectedKeys)
      if (!next.delete(key)) {
        next.add(key)
      }
      select(next)
    },
    toggleEvery: () => select(isEverySelected ? [] : keys),
    stop: () => setState(undefined),
  }
}
