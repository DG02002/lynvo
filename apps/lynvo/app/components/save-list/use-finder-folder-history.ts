import { Result, Schema } from "effect"
import { useEffect, useMemo, useState, useSyncExternalStore } from "react"
import { NavigationType } from "react-router"

const BROWSER_HISTORY_OFFSET_KEY = "__lynvoHistoryOffset"

const browserHistoryStateSchema = Schema.Struct({
  idx: Schema.optional(Schema.Number),
  [BROWSER_HISTORY_OFFSET_KEY]: Schema.optional(Schema.Number),
})

interface FolderHistoryEntry {
  key: string
  folderIds: Array<string>
}

export interface FinderFolderHistoryOptions {
  locationKey: string
  navigationType: NavigationType
  folderIds: Array<string>
}

export const areFolderIdsEqual = (
  firstIds: Array<string>,
  secondIds: Array<string>
) =>
  firstIds.length === secondIds.length &&
  firstIds.every((id, index) => id === secondIds[index])

const getBrowserHistoryState = () => {
  if (globalThis.window === undefined) {
    return undefined
  }
  // `idx` is React Router's browser-history position; this is best-effort
  // metadata that may need revisiting if that implementation changes.
  const state = Schema.decodeUnknownResult(browserHistoryStateSchema)(
    window.history.state
  )
  return Result.isFailure(state) ? undefined : state.success
}

const syncBrowserHistoryOffset = () => {
  const state = getBrowserHistoryState()
  const { idx, [BROWSER_HISTORY_OFFSET_KEY]: offset } = state ?? {}
  if (idx === undefined) {
    return
  }
  if (offset !== undefined) {
    return
  }
  try {
    window.history.replaceState(
      {
        ...window.history.state,
        [BROWSER_HISTORY_OFFSET_KEY]: window.history.length - idx - 1,
      },
      ""
    )
  } catch {
    // A browser history implementation may reject non-cloneable state.
  }
}

const readBrowserForwardEntry = (): boolean => {
  const state = getBrowserHistoryState()
  const { idx: historyIndex, [BROWSER_HISTORY_OFFSET_KEY]: historyOffset } =
    state ?? {}
  if (historyIndex === undefined || historyOffset === undefined) {
    return false
  }
  return historyIndex < window.history.length - historyOffset - 1
}

const subscribeHistory = (notify: () => void) => {
  window.addEventListener("popstate", notify)
  return () => window.removeEventListener("popstate", notify)
}

export const useFinderFolderHistory = ({
  locationKey,
  navigationType,
  folderIds,
}: FinderFolderHistoryOptions) => {
  const [history, setHistory] = useState({
    key: locationKey,
    entries: [{ key: locationKey, folderIds }],
  })
  const browserForwardEntry = useSyncExternalStore(
    subscribeHistory,
    readBrowserForwardEntry,
    () => false
  )
  useEffect(syncBrowserHistoryOffset, [locationKey])
  const { entries } = history
  if (
    history.key !== locationKey ||
    !areFolderIdsEqual(
      entries.find((entry) => entry.key === locationKey)?.folderIds ?? [],
      folderIds
    )
  ) {
    const currentEntry = { key: locationKey, folderIds }
    const previousHistoryKey = history.key
    const updateEntries = (currentEntries: Array<FolderHistoryEntry>) => {
      const previousIndex = currentEntries.findIndex(
        (entry) => entry.key === previousHistoryKey
      )

      if (navigationType === NavigationType.Push) {
        const nextEntries = currentEntries.slice(0, previousIndex + 1)
        nextEntries.push(currentEntry)
        return nextEntries
      }
      if (navigationType === NavigationType.Replace) {
        if (previousIndex === -1) {
          return [currentEntry]
        }
        const nextEntries = currentEntries.slice()
        nextEntries[previousIndex] = currentEntry
        return nextEntries
      }
      return currentEntries.some((entry) => entry.key === locationKey)
        ? currentEntries.slice()
        : [currentEntry]
    }
    setHistory({ key: locationKey, entries: updateEntries(entries) })
  }

  return useMemo(() => {
    const currentIndex = entries.findIndex((entry) => entry.key === locationKey)
    return {
      previousFolderIds:
        currentIndex > 0 ? entries[currentIndex - 1]?.folderIds : undefined,
      forwardFolderIds:
        currentIndex === -1 ? undefined : entries[currentIndex + 1]?.folderIds,
      hasBrowserForwardEntry: browserForwardEntry,
    }
  }, [browserForwardEntry, entries, locationKey])
}
