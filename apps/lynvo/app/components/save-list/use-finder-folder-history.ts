import {
  numeric,
  optional,
  struct,
} from "@dg02002/lynvo-plugin-server-protocol/decoder"
import { useEffect, useMemo, useState, useSyncExternalStore } from "react"

import type { NavigationType } from "~/lib/navigation"

const BROWSER_HISTORY_OFFSET_KEY = "__lynvoHistoryOffset"

const browserHistoryStateSchema = struct({
  __TSR_index: optional(numeric),
  [BROWSER_HISTORY_OFFSET_KEY]: optional(numeric),
})

interface FolderHistoryEntry {
  key: string
  folderCodes: Array<string>
}

export interface FinderFolderHistoryOptions {
  locationKey: string
  navigationType: NavigationType
  folderCodes: Array<string>
}

export const areFolderCodesEqual = (
  firstCodes: Array<string>,
  secondCodes: Array<string>
) =>
  firstCodes.length === secondCodes.length &&
  firstCodes.every((code, index) => code === secondCodes[index])

const getBrowserHistoryState = () => {
  if (globalThis.window === undefined) {
    return undefined
  }
  const state = browserHistoryStateSchema.decode(window.history.state)
  return !state.ok ? undefined : state.success
}

export const keepBrowserHistoryOffset = (state: unknown): object => {
  const offset = getBrowserHistoryState()?.[BROWSER_HISTORY_OFFSET_KEY]
  return {
    ...(typeof state === "object" && state),
    ...(offset !== undefined && { [BROWSER_HISTORY_OFFSET_KEY]: offset }),
  }
}

const syncBrowserHistoryOffset = () => {
  const state = getBrowserHistoryState()
  const { __TSR_index: idx, [BROWSER_HISTORY_OFFSET_KEY]: offset } = state ?? {}
  if (idx === undefined) {
    return
  }
  if (offset !== undefined) {
    return
  }
  try {
    History.prototype.replaceState.call(
      window.history,
      {
        ...window.history.state,
        [BROWSER_HISTORY_OFFSET_KEY]: window.history.length - idx - 1,
      },
      ""
    )
  } catch {
    return
  }
}

const readBrowserForwardEntry = (): boolean => {
  const state = getBrowserHistoryState()
  const {
    __TSR_index: historyIndex,
    [BROWSER_HISTORY_OFFSET_KEY]: historyOffset,
  } = state ?? {}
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
  folderCodes,
}: FinderFolderHistoryOptions) => {
  const [history, setHistory] = useState({
    key: locationKey,
    entries: [{ key: locationKey, folderCodes }],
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
    !areFolderCodesEqual(
      entries.find((entry) => entry.key === locationKey)?.folderCodes ?? [],
      folderCodes
    )
  ) {
    const currentEntry = { key: locationKey, folderCodes }
    const previousHistoryKey = history.key
    const updateEntries = (currentEntries: Array<FolderHistoryEntry>) => {
      const previousIndex = currentEntries.findIndex(
        (entry) => entry.key === previousHistoryKey
      )

      if (navigationType === "push") {
        const nextEntries = currentEntries.slice(0, previousIndex + 1)
        nextEntries.push(currentEntry)
        return nextEntries
      }
      if (navigationType === "replace") {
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
      previousFolderCodes:
        currentIndex > 0 ? entries[currentIndex - 1]?.folderCodes : undefined,
      forwardFolderCodes:
        currentIndex === -1
          ? undefined
          : entries[currentIndex + 1]?.folderCodes,
      hasBrowserForwardEntry: browserForwardEntry,
    }
  }, [browserForwardEntry, entries, locationKey])
}
